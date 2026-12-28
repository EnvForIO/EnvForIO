/**
 * Pasting from a web page: Markdown in the text, the plain text in formulas
 * and code. Ctrl+Shift+V always pastes the plain text (the browser does it).
 */
import { EditorView } from '@codemirror/view'
import { formulaAt, inCode } from '../math/context'
import { htmlToMarkdown } from './html-to-markdown'

export const htmlPasting = EditorView.domEventHandlers({
  paste(event, view) {
    const html = event.clipboardData?.getData('text/html')
    const { from } = view.state.selection.main
    if (!html || formulaAt(view.state, from) || inCode(view.state, from))
      return false
    const text = htmlToMarkdown(html)
    if (!text) return false
    event.preventDefault()
    view.dispatch(view.state.replaceSelection(text), {
      userEvent: 'input.paste',
      scrollIntoView: true,
    })
    return true
  },
})
