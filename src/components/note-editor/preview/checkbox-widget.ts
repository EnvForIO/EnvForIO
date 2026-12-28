/** The check box of "- [ ] task"; ticking it writes the x into the note. */
import { type EditorView, WidgetType } from '@codemirror/view'
import i18n from '@/i18n/config'

function toggle(view: EditorView, box: HTMLElement): void {
  const line = view.state.doc.lineAt(view.posAtDOM(box))
  const mark = /^[\s>]*(?:[-*+]|\d+[.)])\s+\[([ xX])\]/.exec(line.text)
  if (!mark) return
  const at = line.from + mark[0].length - 2
  const insert = mark[1] === ' ' ? 'x' : ' '
  view.dispatch({
    changes: { from: at, to: at + 1, insert },
    userEvent: 'input.toggle',
  })
}

export class CheckboxWidget extends WidgetType {
  constructor(readonly done: boolean) {
    super()
  }

  override eq(other: CheckboxWidget): boolean {
    return other.done === this.done
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = this.done
    box.className = 'note-checkbox'
    box.setAttribute('aria-label', i18n.t('noteEditor.task'))
    // The text decides whether it is ticked, so that undo works too.
    box.addEventListener('mousedown', event => event.preventDefault())
    box.addEventListener('click', event => {
      event.preventDefault()
      toggle(view, box)
    })
    return box
  }

  override ignoreEvent(): boolean {
    return true
  }
}
