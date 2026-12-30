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
        words: { why: 'error.why.diskFull' },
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
