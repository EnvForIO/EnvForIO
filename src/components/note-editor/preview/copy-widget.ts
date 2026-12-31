/**
 * "Save as picture" and "Copy" at the end of a code block's first line, while
 * the block is pointed at or a button has the focus. "Copy" answers in its
 * place, like the app's `CopyButton`, which React draws.
 */
import type { EditorState } from '@codemirror/state'
import { type EditorView, WidgetType } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import i18n from '@/i18n/config'
import { COPIED_FOR, copyText } from '@/lib/copy'
import { codeRanges } from '../code/coloured'
import { askPicture } from '../code/open'
import { button as plainButton } from '../diagrams/tools'

/** The code between the fences, without the marks of a quote around it. */
export const codeOf = (state: EditorState, block: SyntaxNode): string =>
  codeRanges(state, block)
    .map(({ pieces }) =>
      pieces.map(({ from, to }) => state.doc.sliceString(from, to)).join('')
    )
    .join('\n')

export class CopyWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly hasPicture: boolean
  ) {
    super()
  }

  override eq(other: CopyWidget): boolean {
    return other.code === this.code && other.hasPicture === this.hasPicture
  }

  override toDOM(view: EditorView): HTMLElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'note-copy'
    button.textContent = i18n.t('copy.code')
    button.setAttribute('aria-live', 'polite')
    let timer: ReturnType<typeof setTimeout> | undefined
    // The cursor stays where it is.
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => {
      void copyText(this.code).then(done => {
        if (!done) return
        clearTimeout(timer)
        button.textContent = i18n.t('copy.done')
        button.classList.add('note-copied')
        timer = setTimeout(() => {
          button.textContent = i18n.t('copy.code')
          button.classList.remove('note-copied')
        }, COPIED_FOR)
      })
    })
    const tools = document.createElement('span')
    tools.className = 'note-code-tools'
    if (this.hasPicture)
      tools.append(
        plainButton(i18n.t('code.picture.open'), () =>
          // Where the block is by now.
          askPicture(view, view.state, view.posAtDOM(tools))
        )
      )
    tools.append(button)
    return tools
  }

  override ignoreEvent(): boolean {
    return true
  }
}
