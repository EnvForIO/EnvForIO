import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from './alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog'

/** Opened from state, as every dialog in the app is, without a DialogTrigger. */
function DialogPage() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>New project</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Project</DialogTitle>
          <DialogDescription>Its name</DialogDescription>
          <input aria-label="Name" autoFocus />
        </DialogContent>
      </Dialog>
    </>
  )
}

function AlertPage() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Delete</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>Delete it?</AlertDialogTitle>
          <AlertDialogDescription>No undo</AlertDialogDescription>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

describe('focus after a dialog closes', () => {
  it('goes back to the button that opened it, past an autoFocus field', async () => {
    render(<DialogPage />)
    const opener = screen.getByRole('button', { name: 'New project' })
    opener.focus()
    fireEvent.click(opener)
    const name = await screen.findByRole('textbox', { name: 'Name' })
    expect(name).toHaveFocus()
    fireEvent.keyDown(name, { key: 'Escape' })
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('goes back after an alert dialog too', async () => {
    render(<AlertPage />)
    const opener = screen.getByRole('button', { name: 'Delete' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(opener).toHaveFocus())
  })
})
