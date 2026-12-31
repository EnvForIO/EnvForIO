/**
 * The field in which a footnote's words are typed, beside its mark. It is a
 * view of that place in the note and holds nothing of its own: a key goes
 * into the note as the change it is, so nothing is lost whatever happens to
 * the field, and what another program writes there shows in the field. Enter
 * and Escape both only close it.
 *
 * All that is typed is one step of the history, together with the mark when
 * that was new. The changes stand outside the cells of a table on purpose,
 * so its guard must not fit them into one (`structure`).
 */
import { isolateHistory } from '@codemirror/commands'
import { type EditorState, Transaction } from '@codemirror/state'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import i18n from '@/i18n/config'
import { sayNotRead, wholeTree } from '../markdown/reading'
import { structure } from '../table/guard'
import { allFootnotes, footnotesOf, type Mark, wordsOf } from './find'
import { type Float, floatBeside } from './float'
import { linesOf, placeForText } from './place'
import { changeWords, merged, plain, readWords, spliceOf } from './words'

/** CodeMirror adds these to the step before, whatever that was. */
const SAME_STEP = 'input.type.compose'

interface Writing {
  key: string
  field: HTMLTextAreaElement
  float: Float
  /** What the note said there when the field last agreed with it. */
  known: string
  isComposing: boolean
  /** What was put into the note for it, with the empty lines around. */
  made: { from: number; to: number; before: string; after: string } | null
  space: string // after an "[^1]:" that was there without words
  hadFocus: boolean // the editor, which gets it back
  goesOn: boolean // with the step in the history that is the last now
}

const AGAIN = 100 // ms, when the parser had no time

const textOf = (state: EditorState, key: string) =>
  (allFootnotes(state) ?? footnotesOf(state)).texts.get(key)

/** Where "[^1]:" ends. */
const headOf = ({ key, from }: Mark) => from + key.length + 4

const writer = ViewPlugin.fromClass(
  class {
    now: Writing | null = null
    private isOwn = false
    private waiting: ReturnType<typeof setTimeout> | undefined

    constructor(readonly view: EditorView) {}

    update({ docChanged, changes, state, transactions }: ViewUpdate): void {
      const { now } = this
      if (!now || !docChanged) return
      if (now.made) {
        // What others put right beside it is not ours.
        const side = this.isOwn ? 1 : -1
        now.made.from = changes.mapPos(now.made.from, -side)
        now.made.to = changes.mapPos(now.made.to, side)
      }
      if (this.isOwn) return
      // Another step of the history is the last one now.
      if (transactions.some(tr => tr.docChanged && !isRemote(tr)))
        now.goesOn = false
      // Not under the hands of an input method: `write` brings both together.
      if (!now.isComposing) this.follow(state)
    }

    destroy(): void {
      this.close(false)
    }

    open(key: string, anchor: () => DOMRect | null, isNew: boolean): void {
      this.close(false)
      const { view } = this
      if (!wholeTree(view.state)) return sayNotRead()
      const label = document.createElement('label')
      const name = document.createElement('span')
      name.textContent = i18n.t('footnote.name', { label: key })
      const field = document.createElement('textarea')
      field.rows = 2
      field.placeholder = i18n.t('footnote.ask')
      label.append(name, field)
      const hint = document.createElement('p')
      hint.textContent = i18n.t('footnote.askHint')

      const there = textOf(view.state, key)
      const now: Writing = {
        key,
        field,
        float: floatBeside(anchor, 'note-foot-ask', label, hint),
        known: '',
        isComposing: false,
        made: null,
        space: there ? view.state.sliceDoc(headOf(there), there.start) : '',
        hadFocus: view.hasFocus,
        goesOn: isNew,
      }
      this.now = now

      field.addEventListener('input', event => {
        now.isComposing = (event as InputEvent).isComposing
        if (!now.isComposing) this.write()
      })
      field.addEventListener('compositionend', () => {
        now.isComposing = false
        this.write()
      })
      field.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229) return
        const isDone = event.key === 'Enter' && !event.shiftKey
        if (!isDone && event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        this.close(true)
      })
      field.addEventListener('blur', () => {
        // Another window is in front: the field waits.
        if (document.activeElement !== field) this.close(false)
      })
      field.focus()
    }

    /** What was typed since goes into the note, as it is there now. */
    private write(isLast = false): void {
      const { now, view } = this
      if (!now) return
      clearTimeout(this.waiting)
      this.waiting = undefined
      // By half a note the words could go into the middle of it.
      if (!isLast && !wholeTree(view.state, AGAIN)) {
        this.waiting = setTimeout(() => this.write(), AGAIN)
        return
      }
      const mine = plain(now.field.value)
      const there = textOf(view.state, now.key)
      const said = there ? readWords(view.state, there) : ''
      const words = merged(now.known, mine, said)
      if (words !== said) this.change(now, words)
      const after = textOf(view.state, now.key)
      now.known = after ? readWords(view.state, after) : ''
      if (words !== mine) this.show(now, words)
    }

    private change(now: Writing, words: string): void {
      const { state } = this.view
      const text = textOf(state, now.key)
      const { made } = now
      if (!text) {
        const { at, before, after } = placeForText(state, wholeTree(state))
        const head = `${before}[^${now.key}]: `
        // Its further lines: as if "[^1]: " stood there without words.
        const lines = words.split('\n').map((line, i) => {
          const isFirst = i === 0
          return isFirst || line === '' ? line : `    ${line}`
        })
        const insert = head + lines.join('\n') + after
        this.put(now, { from: at, to: at, insert })
        now.made = { from: at, to: at + insert.length, before, after }
        return
      }
      if (words === '' && made) {
        // As it was before, if nobody else wrote into the empty lines.
        const end = Math.max(made.to, text.to)
        const isOurs =
          state.sliceDoc(made.from, text.from) === made.before &&
          state.sliceDoc(text.to, end) === made.after
        const lines = isOurs
          ? { from: made.from, to: end }
          : linesOf(state, text)
        this.put(now, { ...lines, insert: '' })
        now.made = null
        return
      }
      if (words === '') {
        this.put(now, { from: headOf(text), to: text.to, insert: now.space })
        return
      }
      const change = changeWords(state, text, words)
      if (change) this.put(now, change)
    }

    private put(
      now: Writing,
      changes: { from: number; to: number; insert: string }
    ): void {
      this.isOwn = true
      this.view.dispatch({
        changes,
        annotations: [
          structure.of(true),
          ...(now.goesOn ? [] : [isolateHistory.of('before')]),
        ],
        userEvent: now.goesOn ? SAME_STEP : 'input',
      })
      this.isOwn = false
      now.goesOn = true
    }

    /** The note was changed by someone else. */
    private follow(state: EditorState): void {
      const { now } = this
      if (!now) return
      const text = textOf(state, now.key)
      const words = text ? readWords(state, text) : ''
      if (words === now.known) return
      now.known = words
      this.show(now, words)
    }

    /** Puts words into the field; the cursor and a space typed last stay. */
    private show({ field }: Writing, words: string): void {
      const { value, selectionStart, selectionEnd } = field
      const space = words === '' ? '' : (/\s*$/.exec(value)?.[0] ?? '')
      const next = words + space
      const change = spliceOf(value, next)
      if (!change) return
      const { from, to, insert } = change
      const moved = (pos: number) =>
        pos <= from ? pos : Math.max(from, pos - to + from) + insert.length
      field.value = next
      field.setSelectionRange(moved(selectionStart), moved(selectionEnd))
    }

    close(toEditor: boolean): void {
      if (this.waiting !== undefined && this.view.dom.isConnected)
        this.write(true) // no word is lost
      clearTimeout(this.waiting)
      this.waiting = undefined
      const { now } = this
      if (!now) return
      this.now = null // first: a field that goes loses the focus
      now.float.close()
      if (toEditor && now.hadFocus) this.view.focus()
    }
  }
)

const isRemote = (tr: Transaction) => tr.annotation(Transaction.remote) === true

export const footnoteWriter = writer

/** Asks for the words of a footnote that has none. `isNew`: its mark was the
 *  last thing written, and one undo takes back both. */
export function askForWords(
  view: EditorView,
  key: string,
  anchor: () => DOMRect | null,
  isNew = false
): void {
  if (wordsOf(view.state, key) !== '') return
  view.plugin(writer)?.open(key, anchor, isNew)
}

/** Deletes what these footnotes say, with their lines, in one step. */
export function deleteTexts(view: EditorView, keys: readonly string[]): void {
  const texts = allFootnotes(view.state)?.texts
  if (!texts) return sayNotRead()
  const lines = keys.flatMap(key => {
    const text = texts.get(key)
    return text ? [linesOf(view.state, text)] : []
  })
  lines.sort((a, b) => a.from - b.from)
  // Two at the end of a note both take the lines between them.
  const changes = lines.map(({ from, to }, i) => ({
    from: Math.max(from, lines[i - 1]?.to ?? 0),
    to,
  }))
  view.dispatch({
    changes: changes.filter(({ from, to }) => to > from),
    annotations: [isolateHistory.of('full'), structure.of(true)],
    userEvent: 'delete',
  })
}
