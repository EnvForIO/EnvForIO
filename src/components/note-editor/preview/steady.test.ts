/** A change that comes to an editor after its note was closed. */
import { EditorView } from '@codemirror/view'
import { afterEach, expect, it, vi } from 'vitest'
import { createState } from '../setup'
import { keepCursorInPlace } from './steady'

afterEach(() => document.body.replaceChildren())

const TEXT = `a

| a | b |
|---|---|
| 1 | $x$ |

$$
y
$$

\`\`\`mermaid
graph TD; A-->B
\`\`\`
`

// The browser takes the focus away as the text leaves the page, and
// CodeMirror tells the editor of it a moment later.
it('does not measure a note that is closed', async () => {
  const view = new EditorView({
    parent: document.body,
    state: createState(TEXT, () => ({}) as never),
    dispatchTransactions: keepCursorInPlace,
  })
  view.dispatch({ selection: { anchor: TEXT.indexOf('y') } })
  view.focus()
  await vi.waitFor(() => expect(view.hasFocus).toBe(true))
  await new Promise(done => setTimeout(done, 30))
  const measures = vi.spyOn(view, 'coordsAtPos')
  view.destroy()
  view.dispatch({ selection: { anchor: 0 } })
  expect(measures).not.toHaveBeenCalled()
  expect(view.state.selection.main.head).toBe(0)
})
