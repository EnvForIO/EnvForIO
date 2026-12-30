import { expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { BackupsPane } from './BackupsPane'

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
      data: { bytes: 3 * 1024 * 1024, versions: 412, notes: 30 },
    }),
    listDeletedNotes: vi.fn().mockResolvedValue({
      status: 'ok',
      data: [{ id: 5, path: 'Old/Plan.md', deletedAt: 0 }],
    }),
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
  fireEvent.click(screen.getByRole('button', { name: 'Delete all versions' }))
  await waitFor(() => expect(commands.deleteNoteHistory).toHaveBeenCalled())
})

it('brings a deleted note back', async () => {
  render(<BackupsPane />)
  expect(await screen.findByText('Plan')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Bring back' }))
  await waitFor(() => expect(commands.bringBackNote).toHaveBeenCalledWith(5))
})
