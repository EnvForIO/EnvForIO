import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { commands } from '@/lib/tauri-bindings'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { TaskAddRow } from './TaskAddRow'

waitForToastsToClose()

const addTask = vi.fn()
beforeEach(() => {
  addTask.mockReset().mockResolvedValue({ status: 'ok', data: {} })
  Object.assign(commands, { addTask })
})

const type = (text: string) => {
  const field = screen.getByPlaceholderText('Add a task')
  fireEvent.change(field, { target: { value: text } })
  return field
}

describe('TaskAddRow', () => {
  it('shows the day it read, and adds the task with it', async () => {
    render(<TaskAddRow view="MyDay" readsEstimate />)
    await waitFor(() => {
      type('')
      type('send draft due tomorrow 2h') // the mocked today is 2026-11-19
      expect(screen.getByText('Due tomorrow')).toBeInTheDocument()
    })
    expect(screen.getByText('Takes 2h')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByPlaceholderText('Add a task'), {
      key: 'Enter',
    })
    await waitFor(() =>
      expect(addTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'send draft',
          dueDate: '2026-11-20',
          scheduledDate: null,
          estimate: '2h',
        })
      )
    )
  })

  it('gives the words back to the title when a chip is clicked', async () => {
    render(<TaskAddRow />)
    fireEvent.click(
      await waitFor(() => {
        type('')
        type('Compare with Friday')
        type('Watch Freaky Friday')
        return screen.getByRole('button', { name: /Keep "Friday"/ })
      })
    )
    const field = screen.getByPlaceholderText('Add a task')
    fireEvent.keyDown(field, { key: 'Enter' })
    await waitFor(() =>
      expect(addTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Watch Freaky Friday',
          scheduledDate: null,
        })
      )
    )
  })

  it('brings the text back when adding fails', async () => {
    addTask.mockResolvedValue({ status: 'error', error: 'no' })
    render(
      <>
        <TaskAddRow />
        <Toaster />
      </>
    )
    fireEvent.keyDown(type('write intro'), { key: 'Enter' })
    expect(await screen.findByText(/Could not add the task/)).toBeVisible()
    expect(screen.getByPlaceholderText('Add a task')).toHaveValue('write intro')
  })
})
