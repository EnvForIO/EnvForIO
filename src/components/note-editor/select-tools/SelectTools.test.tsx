import { act, fireEvent, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'
import { render } from '@/test/test-utils'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { SelectTools } from './SelectTools'

vi.mock('sonner', () => ({ toast: vi.fn() }))
afterEach(() => vi.mocked(toast).mockClear())

/** A note with `words` selected by the mouse, and the tools at it. */
async function selected(words: string) {
  const text = 'Some words here.'
  const { view } = openNote(text)
  render(<SelectTools view={view} />)
  view.focus()
  fireEvent.mouseDown(view.contentDOM)
  const from = text.indexOf(words)
  view.dispatch({ selection: { anchor: from, head: from + words.length } })
  fireEvent.mouseUp(window)
  expect(screen.queryByRole('toolbar')).toBeNull() // after a moment only
  await screen.findByRole('toolbar')
  const doc = () => view.state.doc.toString()
  const outside = (text: string) =>
    act(() => applyOutside(view, { id: 1, from: doc(), text }))
  return { view, doc, outside }
}

it('works on what is selected, and stays for more', async () => {
  const { doc, outside } = await selected('words')
  outside('First.\n\nSome words here.')
  fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
  expect(doc()).toBe('First.\n\nSome **words** here.')
  fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
  expect(doc()).toBe('First.\n\nSome words here.')
})

it('does nothing when another program changed the words', async () => {
  const { doc, outside } = await selected('words')
  outside('Some wide words here.'.replace('words', 'wxrds'))
  const now = doc()
  fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
  expect(doc()).toBe(now)
  expect(toast).toHaveBeenCalledWith(expect.stringMatching(/changed/))
  expect(screen.queryByRole('toolbar')).toBeNull()
})

it('goes with the first key', async () => {
  const { view } = await selected('words')
  fireEvent.keyDown(view.contentDOM, { key: 'ArrowRight', shiftKey: true })
  expect(screen.queryByRole('toolbar')).toBeNull()
})
