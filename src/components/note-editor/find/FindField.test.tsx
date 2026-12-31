import { expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { openNote } from '../test-editor'
import { openFind } from '.'
import { FindField } from './FindField'

vi.mock('sonner', () => ({ toast: vi.fn() }))

function show(text: string, replaces = false) {
  const { view } = openNote(text)
  render(<FindField view={view} />)
  act(() => void openFind(view, replaces))
  return { view, field: screen.getByPlaceholderText('Find in this note') }
}
const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })

it('takes the focus, says the place, and goes on with Enter', () => {
  const { field } = show('one two one two one')
  expect(field).toHaveFocus()
  type(field, 'one')
  const place = screen.getByRole('status')
  expect(place).toHaveTextContent('1 of 3')
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(place).toHaveTextContent('2 of 3')
  fireEvent.keyDown(field, { key: 'F3', shiftKey: true })
  expect(place).toHaveTextContent('1 of 3')
  type(field, 'elsewhere')
  expect(place).toHaveTextContent('Not found')
  expect(screen.getByLabelText('Next')).toBeDisabled()
})

it('leaves an Enter to the input method that is at work', () => {
  const { field } = show('模型 模型')
  type(field, '模型')
  fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 })
  expect(screen.getByRole('status')).toHaveTextContent('1 of 2')
})

it('replaces with Enter in the second field', () => {
  const { view, field } = show('one two one', true)
  type(field, 'one')
  const insert = screen.getByLabelText('Replace with')
  type(insert, 'three')
  fireEvent.keyDown(insert, { key: 'Enter' })
  expect(view.state.doc.toString()).toBe('three two one')
  fireEvent.click(screen.getByText('Replace all'))
  expect(view.state.doc.toString()).toBe('three two three')
  fireEvent.keyDown(screen.getByText('Replace all'), {
    key: 'z',
    ctrlKey: true,
  })
  expect(view.state.doc.toString()).toBe('three two one')
})

it('takes back a replacement from the field, and keeps the focus', () => {
  const heard = vi.fn()
  window.addEventListener('keydown', heard)
  const undoKey = () =>
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'z',
      ctrlKey: true,
    })
  const { view, field } = show('one two one', true)
  type(field, 'one')
  const insert = screen.getByLabelText('Replace with')
  type(insert, 'three')
  // By key on the button, which has nothing more to do then.
  const all = screen.getByText('Replace all')
  all.focus()
  fireEvent.click(all)
  expect(field).toHaveFocus()
  undoKey()
  expect(view.state.doc.toString()).toBe('one two one')

  // One by one, and back one by one.
  const one = screen.getByText('Replace')
  one.focus()
  fireEvent.click(one)
  expect(one).toHaveFocus()
  fireEvent.click(one)
  expect(field).toHaveFocus()
  expect(view.state.doc.toString()).toBe('three two three')
  undoKey()
  undoKey()
  expect(view.state.doc.toString()).toBe('one two one')
  expect(heard).not.toHaveBeenCalled()

  // Typing in the field again is what the key takes back there.
  fireEvent.click(all)
  type(field, 'two')
  undoKey()
  expect(view.state.doc.toString()).toBe('three two three')
  window.removeEventListener('keydown', heard)
})

it('keeps the focus when the last match goes by itself', () => {
  const { view, field } = show('one')
  type(field, 'one')
  screen.getByLabelText('Next').focus()
  act(() => view.dispatch({ changes: { from: 0, to: 3 } }))
  expect(field).toHaveFocus()
})

it('closes with Escape, which nobody else hears of', () => {
  const { view, field } = show('one two')
  const heard = vi.fn()
  window.addEventListener('keydown', heard)
  type(field, 'two')
  fireEvent.keyDown(field, { key: 'Escape' })
  window.removeEventListener('keydown', heard)
  expect(screen.queryByRole('search')).not.toBeInTheDocument()
  expect(heard).not.toHaveBeenCalled()
  const { from, to } = view.state.selection.main
  expect(view.state.sliceDoc(from, to)).toBe('two')
})
