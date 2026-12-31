/**
 * What `[^` offers: a new footnote, whose words are then typed on the spot,
 * and those the note has. A Chinese keyboard gives 【…… for the same keys.
 */
import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete'
import { isolateHistory } from '@codemirror/commands'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import i18n from '@/i18n/config'
import { formulaAt, inCode } from '../math/context'
import { keysOf, wordsOf } from './find'
import { askForWords } from './write'

const LONGEST = 80 // characters of what a footnote says

/** `key`: that footnote, or for a new one what gives its label by then. */
function put(
  key: string | ((state: EditorState) => string)
): Completion['apply'] {
  return (view: EditorView, _: Completion, from: number, to: number) => {
    const line = view.state.doc.lineAt(to)
    // Inside a finished mark, the rest of it goes.
    const rest = /^[^\s^[\]]*[\]】]/.exec(line.text.slice(to - line.from))
    const isNew = typeof key !== 'string'
    const label = isNew ? key(view.state) : key
    const insert = `[^${label}]`
    const end = from + insert.length
    view.dispatch({
      changes: { from, to: to + (rest?.[0].length ?? 0), insert },
      selection: { anchor: end },
      annotations: isolateHistory.of('full'),
      userEvent: 'input.complete',
    })
    if (!isNew) return
    // In a cell the table may have moved it.
    const place = view.state.selection.main.head
    const here = () => {
      const at = view.coordsAtPos(place)
      return at && new DOMRect(at.left, at.top, 0, at.bottom - at.top)
    }
    askForWords(view, label, here, true)
  }
}

/** The label for a new one: what was typed, else the next number. */
function newKey(typed: string, taken: readonly string[]): string {
  if (typed && !taken.includes(typed)) return typed
  const numbers = taken.map(Number).filter(Number.isSafeInteger)
  return String(Math.max(0, ...numbers) + 1)
}

function options(state: EditorState, typed: string): Completion[] {
  const taken = keysOf(state)
  const fresh: Completion = {
    label: i18n.t('footnote.new'),
    detail: `[^${newKey(typed, taken)}]`,
    apply: put(state => newKey(typed, keysOf(state))),
  }
  const query = typed.toLowerCase()
  const those = taken
    .map(key => ({ key, words: wordsOf(state, key).replace(/\s+/g, ' ') }))
    .filter(
      ({ key, words }) =>
        key.toLowerCase().startsWith(query) ||
        words.toLowerCase().includes(query)
    )
    .map(({ key, words }): Completion => ({
      label: words.slice(0, LONGEST) || i18n.t('footnote.noText'),
      detail: `[^${key}]`,
      apply: put(key),
    }))
  // The whole label of one there is was typed: that one is meant.
  const isThere = those.findIndex(({ detail }) => detail === `[^${typed}]`)
  return isThere < 0
    ? [fresh, ...those]
    : [...those.splice(isThere, 1), fresh, ...those]
}

export function suggestFootnotes(
  context: CompletionContext
): CompletionResult | null {
  const { state, pos } = context
  const open = context.matchBefore(/(?:\[\^|【……|\[……|【\^)[^\s^[\]【】]*$/)
  if (!open || formulaAt(state, pos) || inCode(state, pos)) return null
  const typed = open.text.replace(/^.(?:\^|……)/, '')
  return { from: open.from, options: options(state, typed), filter: false }
}
