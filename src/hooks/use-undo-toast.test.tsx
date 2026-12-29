import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type Undone } from '@/lib/tauri-bindings'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  waitForToastsToClose,
} from '@/test/test-utils'
import { Toaster } from '@/components/ui/sonner'
import { useUndoShortcut } from './use-undo-shortcut'
import { useDeleteAndOfferUndo, useUndoAndTell } from './use-undo-toast'

waitForToastsToClose()

const undone = (change: Partial<Undone> = {}) => ({
  status: 'ok' as const,
  data: {
    what: 'Delete phase',
    outcome: 'Back' as const,
    titles: ['Phase 1'],
    note: null,
    isRedo: false,
    undid: 9,
    back: 12,
    ...change,
  },
})

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { data: unknown }) => r.data,
  commands: { undo: vi.fn() },
}))

beforeEach(() => {
  vi.mocked(commands.undo).mockReset()
  vi.mocked(commands.undo).mockResolvedValue(undone())
})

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
  expect(await screen.findByText('Brought back: Phase 1')).toBeInTheDocument()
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

it('takes "Deleted" away once Ctrl+Z has undone that', async () => {
  vi.mocked(commands.undo).mockResolvedValue(undone({ undid: 30 }))
  render(
    <>
      <Row title="C" change={30} />
      <Last />
      <Toaster />
    </>
  )
  fireEvent.click(screen.getByText('delete C'))
  await screen.findByText('Deleted "C"')
  fireEvent.click(screen.getByText('undo last'))
  await screen.findByText('Brought back: Phase 1')
  await waitFor(() =>
    expect(screen.queryByText('Deleted "C"')).not.toBeInTheDocument()
  )
})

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

it('names what is gone after Ctrl+Z, and offers to do it again', async () => {
  vi.mocked(commands.undo).mockResolvedValueOnce(
    undone({ what: 'Add task', outcome: 'Gone', titles: ['send draft'] })
  )
  render(
    <>
      <Last />
      <Toaster />
    </>
  )
  fireEvent.click(screen.getByText('undo last'))
  expect(
    await screen.findByText('Removed again: send draft')
  ).toBeInTheDocument()
  fireEvent.click(screen.getByText('Redo'))
  await vi.waitFor(() =>
    expect(vi.mocked(commands.undo).mock.calls).toEqual([[null], [12]])
  )
})

function Shortcut({ isOpen }: { isOpen: boolean }) {
  useUndoShortcut()
  return isOpen && <div role="menu">menu</div>
}

it('leaves Ctrl+Z alone while a menu is open', async () => {
  const press = () =>
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
  const { rerender } = render(<Shortcut isOpen />)
  press()
  rerender(<Shortcut isOpen={false} />)
  expect(commands.undo).not.toHaveBeenCalled()
  press()
  await vi.waitFor(() => expect(commands.undo).toHaveBeenCalledOnce())
})
