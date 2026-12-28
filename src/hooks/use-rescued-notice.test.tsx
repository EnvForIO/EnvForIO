import { expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { render, screen } from '@/test/test-utils'
import { Toaster } from '@/components/ui/sonner'
import { useRescuedNotice } from './use-rescued-notice'

function Window() {
  useRescuedNotice()
  return <Toaster />
}

it('says which backup was used and where the old file is', async () => {
  vi.mocked(commands.takeRescued).mockResolvedValueOnce({
    backupOf: new Date(2026, 11, 27, 9, 15).getTime(),
    kept: 'C:\\data\\envio_old.db',
  })
  render(<Window />)
  expect(await screen.findByText(/backup of .*27.*2026/)).toBeInTheDocument()
  expect(screen.getByText(/envio_old\.db/)).toBeInTheDocument()
})
