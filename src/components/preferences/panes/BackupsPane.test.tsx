import { expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { BackupsPane } from './BackupsPane'

const size = vi.hoisted(() => ({
  bytes: 3 * 1024 * 1024,
  versions: 412,
  notes: 30,
  isOn: true,
  expiring: 0,
  damaged: 0,
}))
vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { data: unknown }) => r.data,
  commands: {
    listBackups: vi.fn().mockResolvedValue([
      { name: 'daily_a.db', kind: 'daily', madeAt: 0, size: 2048 },
      { name: 'update_b.db', kind: 'update', madeAt: 0, size: 1024 },
    ]),
    getBackupProblem: vi.fn().mockResolvedValue(null),
    restoreBackup: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    getNoteHistorySize: vi.fn().mockResolvedValue({
      status: 'ok',
      data: size,
    }),
    listDeletedNotes: vi.fn().mockResolvedValue({
      status: 'ok',
      data: [{ id: 5, path: 'Old/Plan.md', deletedAt: 0 }],
    }),
    turnNoteHistory: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    deleteNoteHistory: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    bringBackNote: vi
      .fn()
      .mockResolvedValue({ status: 'ok', data: 'Old/Plan.md' }),
  },
}))

it('restores the chosen backup only after asking', async () => {
  render(<BackupsPane />)
  expect(await screen.findByText('Before an update')).toBeInTheDocument()
  const [daily] = screen.getAllByRole('button', { name: 'Restore' })
  fireEvent.click(daily as HTMLElement)
  expect(commands.restoreBackup).not.toHaveBeenCalled()
  const dialog = screen.getByRole('alertdialog')
  expect(dialog).toHaveTextContent('backed up first')
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
  await waitFor(() =>
    expect(commands.restoreBackup).toHaveBeenCalledWith('daily_a.db')
  )
})

it('says when the daily backup fails, and why', async () => {
  vi.mocked(commands.getBackupProblem).mockResolvedValueOnce({
    reason: {
      type: 'Refused',
      said: {
        key: 'error.backups.save',
        values: {},
        words: { why: { key: 'error.why.diskFull', values: {}, words: {} } },
      },
    },
    newest: null,
  })
  render(<BackupsPane />)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent(
    'daily backup failed: The backup was not saved: the disk is full'
  )
  expect(alert).toHaveTextContent('There is no daily backup yet')
})

it('deletes all versions of the notes only after asking', async () => {
  render(<BackupsPane />)
  expect(await screen.findByText('412 versions, 3.0 MB')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Delete all versions/ }))
  expect(commands.deleteNoteHistory).not.toHaveBeenCalled()
  expect(screen.getByRole('alertdialog')).toHaveTextContent('notes stay')
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'This deletes 412 versions, 3.0 MB. '
  )
  expect(screen.getByRole('alertdialog')).toHaveTextContent('cannot be undone')
  fireEvent.click(screen.getByRole('button', { name: 'Delete all versions' }))
  await waitFor(() => expect(commands.deleteNoteHistory).toHaveBeenCalled())
})

it('turns versions off, and leaves those that are there', async () => {
  vi.mocked(commands.deleteNoteHistory).mockClear()
  render(<BackupsPane />)
  await screen.findByText('412 versions, 3.0 MB')
  const keep = screen.getByRole('switch', { name: 'Keep versions' })
  expect(keep).toBeChecked()
  screen.getByText(/If you turn this off/)
  vi.mocked(commands.getNoteHistorySize).mockResolvedValue({
    status: 'ok',
    data: { ...size, isOn: false, expiring: 12 },
  })
  fireEvent.click(keep)
  await waitFor(() =>
    expect(commands.turnNoteHistory).toHaveBeenCalledWith(false)
  )
  await screen.findByText(/No new versions are made/)
  screen.getByText(/turn this on again, 12 old versions are deleted/)
  expect(keep).not.toBeChecked()
  screen.getByText('412 versions, 3.0 MB')
  screen.getByRole('button', { name: /Delete all versions/ })
  expect(commands.deleteNoteHistory).not.toHaveBeenCalled()
})

it('brings a deleted note back', async () => {
  render(<BackupsPane />)
  expect(await screen.findByText('Plan')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Bring back' }))
  await waitFor(() => expect(commands.bringBackNote).toHaveBeenCalledWith(5))
})

it('offers to delete a damaged history that has no versions beside it', async () => {
  vi.mocked(commands.getNoteHistorySize).mockResolvedValue({
    status: 'ok',
    data: { ...size, versions: 0, bytes: 0, damaged: 2 * 1024 * 1024 },
  })
  render(<BackupsPane />)
  await screen.findByText('No versions')
  screen.getByText(/A damaged version history of 2.0 MB is still there/)
  fireEvent.click(screen.getByRole('button', { name: /Delete all versions/ }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'This deletes the damaged version history, 2.0 MB. '
  )
})
