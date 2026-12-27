import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { fireEvent, render, screen } from '@/test/test-utils'
import { Toaster } from '@/components/ui/sonner'
import { useDeleteAndOfferUndo } from './use-undo-toast'

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { data: unknown }) => r.data,
  commands: {
    undo: vi.fn().mockResolvedValue({ status: 'ok', data: 'Delete module' }),
  },
}))

function Module({ onGone }: { onGone: () => void }) {
  const offerUndo = useDeleteAndOfferUndo()
  return (
    <button
      onClick={() => offerUndo('Phase 1', Promise.resolve().then(onGone))}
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
  expect(commands.undo).toHaveBeenCalledOnce()
})
