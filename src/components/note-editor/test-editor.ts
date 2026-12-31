/**
 * For tests: a real editor in jsdom, typed into the way a keyboard does it,
 * through the input handlers and the keymap. `|` in a text is the cursor.
 */
import { undo } from '@codemirror/commands'
import { EditorView, runScopeHandlers } from '@codemirror/view'
import { afterEach } from 'vitest'
import type { NoteEditorProps } from './host'
import { inPlace } from './properties/steps'
import { createState } from './setup'
import './test-parser'

// jsdom does no layout, and CodeMirror measures its text.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList

// An open editor goes on drawing by itself, also when jsdom is gone.
const open: EditorView[] = []
afterEach(() => open.splice(0).forEach(view => view.destroy()))

export function openNote(text: string, props: Partial<NoteEditorProps> = {}) {
  const at = text.indexOf('|')
  const host: NoteEditorProps = {
    noteKey: 'a',
    initialText: '',
    onChange: () => undefined,
    suggestLinks: () => Promise.resolve([]),
    openLink: () => undefined,
    saveImage: () => Promise.resolve('assets/a.png'),
    imageUrl: path => path,
    ...props,
  }
  const view = new EditorView({
    parent: document.body,
    dispatchTransactions: (transactions, view) =>
      view.update(inPlace(transactions)),
    state: createState(
      at < 0 ? text : text.slice(0, at) + text.slice(at + 1),
      () => host
    ),
  })
  open.push(view)
  view.dispatch({ selection: { anchor: Math.max(at, 0) } })

  const type = (text: string) => {
    for (const char of text) {
      const { from, to } = view.state.selection.main
      const insert = () =>
        view.state.update(view.state.replaceSelection(char), {
          userEvent: 'input.type',
        })
      const handlers = view.state.facet(EditorView.inputHandler)
      const handled = handlers.some(h => h(view, from, to, char, insert))
      if (!handled) view.dispatch(insert())
    }
  }
  const press = (key: string, shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key, shiftKey })
    return runScopeHandlers(view, event, 'editor')
  }
  const read = () => {
    const { head } = view.state.selection.main
    const doc = view.state.doc.toString()
    return `${doc.slice(0, head)}|${doc.slice(head)}`
  }
  return { view, type, press, read, undo: () => undo(view) }
}
