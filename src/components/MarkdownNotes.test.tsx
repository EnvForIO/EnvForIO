/** Notes in the database: when they are saved, and that nothing is lost. */
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { findNoteEditor, writeNote } from '@/test/note-editor'
import { MarkdownNotes } from './MarkdownNotes'

const save = vi.fn<(text: string) => Promise<boolean>>()
const onLeave = vi.fn()

function Page() {
  const [saved, setSaved] = useState('old')
  const [shown, setShown] = useState(true)
  return (
    <>
      <button onClick={() => setSaved('from elsewhere')}>elsewhere</button>
      <button onClick={() => setShown(false)}>go</button>
      {shown && (
        <MarkdownNotes
          saved={saved}
          onSave={async text => {
            const done = await save(text)
            if (done) setSaved(text)
            return done
          }}
          placeholder="Write"
          onLeave={onLeave}
        />
      )}
    </>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  save.mockResolvedValue(true)
  render(<Page />)
})

afterEach(() => vi.useRealTimers())

it('saves when the typing rests, and the editor stays', async () => {
  const view = await findNoteEditor()
  vi.useFakeTimers() // the rest is as long as it is, on a busy computer too
  writeNote(view, 'a')
  writeNote(view, 'ab')
  expect(save).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(1000))
  vi.useRealTimers()
  expect(save.mock.calls).toEqual([['ab']])
  expect(await findNoteEditor()).toBe(view)
  expect(view.state.doc.toString()).toBe('ab')
})

it('keeps what could not be saved, and tries again on leaving', async () => {
  save.mockResolvedValueOnce(false)
  const view = await findNoteEditor()
  writeNote(view, 'precious')
  fireEvent.blur(view.contentDOM)
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(view.state.doc.toString()).toBe('precious')
  fireEvent.click(screen.getByText('go'))
  expect(save.mock.calls).toEqual([['precious'], ['precious']])
})

it('follows a change from elsewhere, unless something is typed', async () => {
  const view = await findNoteEditor()
  fireEvent.click(screen.getByText('elsewhere'))
  expect(view.state.doc.toString()).toBe('from elsewhere')
  fireEvent.click(screen.getByText('go'))
  expect(save).not.toHaveBeenCalled()
})

it('does not let a change from elsewhere take what is typed', async () => {
  const view = await findNoteEditor()
  writeNote(view, 'mine')
  fireEvent.click(screen.getByText('elsewhere'))
  expect(view.state.doc.toString()).toBe('mine')
  fireEvent.keyDown(view.contentDOM, { key: 'Escape' })
  expect(onLeave).toHaveBeenCalledOnce()
})
