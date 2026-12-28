/** What cannot be read as an estimate is said at its field, and sent nowhere. */
import { toast } from 'sonner'
import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type Task } from '@/lib/tauri-bindings'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { TaskProperties } from './TaskProperties'

const task = {
  id: 1,
  title: 'Plot',
  note: '',
  estimateMinutes: 45,
  subtaskCount: 0,
  projectId: null,
  parentId: null,
  ideaId: null,
  scheduledDate: null,
  dueDate: null,
} as unknown as Task

const updateTask = vi.fn()
const error = vi.spyOn(toast, 'error')
beforeEach(() => {
  updateTask.mockReset().mockResolvedValue({ status: 'ok', data: task })
  error.mockClear()
  Object.assign(commands, {
    updateTask,
    getTask: vi.fn().mockResolvedValue({ status: 'ok', data: task }),
    listProjects: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
  })
})

const settle = () =>
  act(async () => void (await new Promise(r => setTimeout(r))))
const show = () => {
  const { unmount } = render(<TaskProperties task={task} />)
  return { unmount, field: screen.getByRole('textbox', { name: 'Estimate' }) }
}
const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })
const sent = () => updateTask.mock.calls.map(([, update]) => update.estimate)

it('keeps a wrong estimate, says so there, and saves the corrected one once', async () => {
  const { field } = show()
  type(field, '2 hrs maybe')
  expect(screen.queryByText(/Not a time/)).toBeNull()
  fireEvent.blur(field)
  await settle()
  expect(sent()).toEqual([])
  expect(error).not.toHaveBeenCalled()
  expect(field).toHaveValue('2 hrs maybe')
  expect(field).toBeInvalid()
  expect(field).toHaveAccessibleDescription(
    'Not a time. Write 45m, 2h or 1h30m.'
  )
  type(field, '2h')
  expect(field).toBeValid()
  field.focus()
  fireEvent.keyDown(field, { key: 'Enter' })
  await settle()
  expect(sent()).toEqual(['2h'])
})

it('goes back to the saved estimate on Escape', () => {
  const { field } = show()
  type(field, 'x')
  fireEvent.blur(field)
  fireEvent.keyDown(field, { key: 'Escape' })
  expect(field).toHaveValue('45m')
  expect(field).toBeValid()
})

it('drops a wrong estimate when the pane goes away, and saves a right one', async () => {
  const wrong = show()
  type(wrong.field, 'x')
  wrong.unmount()
  await settle()
  expect(sent()).toEqual([])
  const right = show()
  type(right.field, '3h')
  right.unmount()
  await settle()
  expect(sent()).toEqual(['3h'])
})

it('steps with the arrows, and saves only when left', async () => {
  const { field } = show()
  fireEvent.keyDown(field, { key: 'ArrowUp' })
  fireEvent.keyDown(field, { key: 'ArrowUp', shiftKey: true })
  expect(field).toHaveValue('2h')
  expect(sent()).toEqual([])
  fireEvent.blur(field)
  await settle()
  expect(sent()).toEqual(['2h'])
})
