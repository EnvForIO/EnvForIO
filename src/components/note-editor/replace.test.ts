import { redo, undo } from '@codemirror/commands'
import { expect, it, vi } from 'vitest'
import { openEditor } from './replace'
import { openNote } from './test-editor'

it('puts a text in as one step that Ctrl+Z takes back', () => {
  const onChange = vi.fn()
  const { view, type } = openNote('# A\n\none|\n\ntwo\n', { onChange })
  const editor = openEditor(view, () => true)
  type(' more')
  expect(editor.put('# A\n\nold\n\ntwo\n')).toBe(true)
  expect(onChange).toHaveBeenLastCalledWith('# A\n\nold\n\ntwo\n')
  expect(editor.text()).toBe('# A\n\nold\n\ntwo\n')
  type('!')

  undo(view) // the typing after it
  expect(editor.text()).toBe('# A\n\nold\n\ntwo\n')
  undo(view)
  expect(editor.text()).toBe('# A\n\none more\n\ntwo\n')
  expect(onChange).toHaveBeenLastCalledWith('# A\n\none more\n\ntwo\n')
  redo(view)
  expect(editor.text()).toBe('# A\n\nold\n\ntwo\n')
})

it('keeps the line ends of the note, and does nothing once it is gone', () => {
  const { view } = openNote('a\r\nb\r\n')
  let isThere = true
  const editor = openEditor(view, () => isThere)
  editor.put('a\nc\n')
  expect(editor.text()).toBe('a\r\nc\r\n')
  isThere = false
  expect(editor.put('lost')).toBe(false)
  expect(editor.text()).toBe('a\r\nc\r\n')
})
