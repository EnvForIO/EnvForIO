import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import {
  fireEvent,
  render,
  screen,
  within,
  waitForToastsToClose,
} from '@/test/test-utils'
import { Toaster } from '@/components/ui/sonner'
import { useDeleteAndOfferUndo, useUndoAndTell } from './use-undo-toast'

waitForToastsToClose()

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { data: unknown }) => r.data,
  commands: {
    undo: vi.fn().mockResolvedValue({ status: 'ok', data: 'Delete module' }),
  },
}))

beforeEach(() => void vi.mocked(commands.undo).mockClear())

function Module({ onGone }: { onGone: () => void }) {
  const offerUndo = useDeleteAndOfferUndo()
  return (
    <button
      onClick={() =>
        offerUndo(
          'Phase 1',
          Promise.resolve(9).then(change => {
            onGone()
            return change
          })
        )
      }
    >
      delete
    </button>
  )
}

function Page() {
  const [there, setThere] = useState(true)
  return (
    <>
      {there && <Module onGone={() => setThere(false)} />}
      <Toaster />
    </>
  )
}

it('offers undo although what was deleted is off the page', async () => {
  render(<Page />)
  fireEvent.click(screen.getByText('delete'))
  expect(await screen.findByText('Deleted "Phase 1"')).toBeInTheDocument()
  expect(screen.queryByText('delete')).not.toBeInTheDocument()
  fireEvent.click(screen.getByText('Undo'))
  expect(await screen.findByText('Undone: Delete module')).toBeInTheDocument()
  expect(vi.mocked(commands.undo).mock.calls).toEqual([[9]])
})

function Row({ title, change }: { title: string; change: number }) {
  const offerUndo = useDeleteAndOfferUndo()
  return (
    <button onClick={() => offerUndo(title, Promise.resolve(change))}>
      delete {title}
    </button>
  )
}

it('undoes what the toast is about, not the last change', async () => {
  render(
    <>
      <Row title="A" change={1} />
      <Row title="B" change={2} />
      <Toaster />
    </>
  )
  fireEvent.click(screen.getByText('delete A'))
  fireEvent.click(screen.getByText('delete B'))
  const toastA = (await screen.findByText('Deleted "A"')).closest('li')
  await screen.findByText('Deleted "B"')
  fireEvent.click(within(toastA as HTMLElement).getByText('Undo'))
  await vi.waitFor(() =>
    expect(vi.mocked(commands.undo).mock.calls).toEqual([[1]])
  )
})

function Last() {
  const undo = useUndoAndTell()
  return <button onClick={() => undo()}>undo last</button>
}

it('says how to go on when the last change cannot be undone', async () => {
  vi.mocked(commands.undo).mockRejectedValueOnce(new Error('Edit task (gone)'))
  render(
    <>
      <Last />
      <Toaster />
    </>
  )
  fireEvent.click(screen.getByText('undo last'))
  expect(
    await screen.findByText('Could not undo: Edit task (gone)')
  ).toBeInTheDocument()
  expect(screen.getByText(/Press Ctrl\+Z again/)).toBeInTheDocument()
  expect(vi.mocked(commands.undo).mock.calls).toEqual([[null]])
})
