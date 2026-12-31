/**
 * The pointer on a footnote: resting on a mark shows what it says in a card,
 * a click goes there, and the words after it lead back. A mark that says
 * nothing yet asks for its words. Works the same in the text and in a drawn
 * table. By keyboard: Ctrl+Enter goes there and back with the cursor,
 * Ctrl+Shift+Space shows the card.
 *
 * In a note that is only read it does so where the text is there, and never
 * asks for one.
 */
import { type EditorView, keymap, ViewPlugin } from '@codemirror/view'
import i18n from '@/i18n/config'
import { drawWords } from './draw'
import { markAt, textAt, wordsOf } from './find'
import { type Float, floatBeside } from './float'
import { goBack, goToText } from './go'
import { askForWords } from './write'

const OPEN_AFTER = 350 // ms, as for a link
const CLOSE_AFTER = 200 // ms, enough to move onto the card

const MARK = '.note-foot'
const isMac = navigator.userAgent.includes('Mac')

/** What a drawn mark says: its own words, or those of its footnote. */
function wordsBehind(view: EditorView, mark: HTMLElement): string {
  const { said, foot } = mark.dataset
  return said ?? wordsOf(view.state, foot ?? '')
}

const pointer = ViewPlugin.fromClass(
  class {
    private card: { mark: HTMLElement; float: Float } | null = null
    /** What comes under the pointer that still rests there is not pointed at. */
    private clickedAt = { x: -1, y: -1 }
    private timer: ReturnType<typeof setTimeout> | undefined

    constructor(readonly view: EditorView) {
      const { contentDOM } = view
      // Before all others: neither the cursor nor a table's source comes.
      contentDOM.addEventListener('mousedown', this.press, true)
      contentDOM.addEventListener('click', this.click, true)
      contentDOM.addEventListener('mouseover', this.over)
      contentDOM.addEventListener('mouseleave', this.leave)
      view.dom.addEventListener('keydown', this.key, true)
    }

    destroy(): void {
      const { contentDOM, dom } = this.view
      contentDOM.removeEventListener('mousedown', this.press, true)
      contentDOM.removeEventListener('click', this.click, true)
      contentDOM.removeEventListener('mouseover', this.over)
      contentDOM.removeEventListener('mouseleave', this.leave)
      dom.removeEventListener('keydown', this.key, true)
      this.close()
    }

    update(update: { docChanged: boolean }): void {
      if (update.docChanged) this.close()
    }

    // -- the card ------------------------------------------------------------

    close = (): void => {
      clearTimeout(this.timer)
      this.card?.float.close()
      this.card = null
      document.removeEventListener('scroll', this.close, true)
      window.removeEventListener('blur', this.close)
    }

    show(mark: HTMLElement): void {
      this.close()
      const words = wordsBehind(this.view, mark)
      const isReading = this.view.state.readOnly
      if (words === '' && isReading) return
      const content = words ? drawWords(words) : document.createElement('p')
      if (words === '') {
        content.className = 'note-foot-none'
        content.textContent = i18n.t('footnote.askByClick')
      }
      const float = floatBeside(
        () => (mark.isConnected ? mark.getBoundingClientRect() : null),
        'note-foot-card',
        content
      )
      float.box.addEventListener('mouseenter', () => clearTimeout(this.timer))
      float.box.addEventListener('mouseleave', this.leave)
      this.card = { mark, float }
      document.addEventListener('scroll', this.close, true)
      window.addEventListener('blur', this.close)
    }

    private over = (event: MouseEvent): void => {
      const target = event.target as Element
      const mark = target.closest<HTMLElement>(MARK)
      if (!mark) {
        if (this.card) this.leave()
        else clearTimeout(this.timer)
        return
      }
      clearTimeout(this.timer)
      if (this.card?.mark === mark) return
      const { x, y } = this.clickedAt
      if (event.clientX === x && event.clientY === y) return
      if (event.buttons !== 0 || document.querySelector('[role="menu"]')) return
      if (this.card) this.show(mark)
      else this.timer = setTimeout(() => this.show(mark), OPEN_AFTER)
    }

    private leave = (): void => {
      clearTimeout(this.timer)
      this.timer = setTimeout(this.close, CLOSE_AFTER)
    }

    private key = (event: KeyboardEvent): void => {
      if (!this.card || /^(Control|Shift|Meta)$/.test(event.key)) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      this.close() // typing goes on under it
    }

    // -- clicks ---------------------------------------------------------------

    /** What a click at this place is for. An open mark is text to edit, and
     *  only Ctrl leads on from it. */
    private aim(event: MouseEvent): (() => unknown) | null {
      if (event.button !== 0) return null
      const { view } = this
      const target = event.target as Element
      const back = target.closest<HTMLElement>('[data-back]')?.dataset['back']
      if (back !== undefined) return () => goBack(view, back, false)
      const withCtrl = isMac ? event.metaKey : event.ctrlKey
      const mark = target.closest<HTMLElement>(
        withCtrl ? `${MARK}, .note-foot-open` : MARK
      )
      if (!mark) return null
      const key = mark.dataset['foot']
      // Said on the spot: its words are here, and a click opens them.
      if (key === undefined) {
        if (view.state.readOnly) return null
        const at = view.posAtDOM(mark)
        return () => {
          view.dispatch({ selection: { anchor: at + 2 } })
          view.focus()
        }
      }
      return () => {
        if (goToText(view, key, view.posAtDOM(mark), false)) return
        if (view.state.readOnly) return
        const rect = mark.getBoundingClientRect()
        askForWords(view, key, () =>
          mark.isConnected ? mark.getBoundingClientRect() : rect
        )
      }
    }

    private press = (event: MouseEvent): void => {
      this.close()
      if (!this.aim(event)) return
      event.preventDefault()
      event.stopPropagation()
    }

    private click = (event: MouseEvent): void => {
      const act = this.aim(event)
      if (!act) return
      event.preventDefault()
      event.stopPropagation()
      this.clickedAt = { x: event.clientX, y: event.clientY }
      act()
    }

    /** The card of the mark at the cursor. */
    showAtCursor(): boolean {
      const { view } = this
      const mark = markAt(view.state, view.state.selection.main.head)
      if (!mark) return false
      const drawn = view.contentDOM.querySelectorAll<HTMLElement>(
        `.note-foot-open, ${MARK}`
      )
      const element = [...drawn].find(e => {
        const at = view.posAtDOM(e)
        return at >= mark.from && at <= mark.to
      })
      if (element) this.show(element)
      return element !== undefined
    }
  }
)

/** Ctrl+Enter: from a mark to its words, and from there back. */
function follow(view: EditorView): boolean {
  const { head } = view.state.selection.main
  const mark = markAt(view.state, head)
  if (mark) {
    if (goToText(view, mark.key, mark.from, true)) return true
    const { left, bottom } = view.coordsAtPos(mark.to) ?? { left: 0, bottom: 0 }
    askForWords(view, mark.key, () => new DOMRect(left, bottom, 0, 0))
    return true
  }
  const text = textAt(view.state, head)
  return text !== undefined && goBack(view, text.key, true)
}

export const footnotePointer = pointer

export const footnoteKeys = keymap.of([
  { key: 'Mod-Enter', run: follow },
  {
    key: 'Mod-Shift-Space',
    run: view => view.plugin(pointer)?.showAtCursor() ?? false,
  },
])
