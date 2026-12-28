/** Picking several tasks, over two lists of a page, and changing them. */
import { beforeEach, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { commands, type Task } from '@/lib/tauri-bindings'
import { usePickedTasks } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
  within,
} from '@/test/test-utils'
import { PickedTasksBar } from './PickedTasksBar'
import { SortableTasks } from './SortableTasks'
import { usePickingOn } from './usePicking'

waitForToastsToClose()

const task = (id: number, more: Partial<Task> = {}) =>
  ({
    id,
    title: `task ${id}`,
    parentId: null,
    parentTitle: null,
    ideaId: null,
    isImportant: false,
    isPinned: false,
    dueDate: null,
    doneAt: null,
    sortOrder: id,
    projectId: null,
    estimateMinutes: null,
    scheduledDate: null,
    startTime: null,
    subtaskCount: 0,
    subtasksDone: 0,
    ...more,
  }) as Task

const changeTasks = vi.fn()
const deleteTasks = vi.fn()

function Page({ of = 'all' }: { of?: string }) {
  usePickingOn(of)
  return (
    <>
      <SortableTasks
        tasks={[task(1), task(2), task(3, { parentId: 2, title: 'part' })]}
        view="MyDay"
      />
      <SortableTasks tasks={[task(4), task(5)]} view="MyDay" />
      <PickedTasksBar />
      <Toaster />
    </>
  )
}

const row = (id: number) =>
  document.querySelector(`[data-task-row="${id}"]`) as HTMLElement
const picked = () => usePickedTasks.getState().selection.ids.map(Number)
const click = (id: number, more = {}) => fireEvent.click(row(id), more)
const key = (id: number, name: string, more = {}) =>
  act(() => {
    row(id).focus()
    fireEvent.keyDown(row(id), { key: name, ...more })
  })

beforeEach(() => {
  act(() => useUIStore.getState().selectTask(null))
  changeTasks.mockReset().mockResolvedValue({ status: 'ok', data: 7 })
  deleteTasks.mockReset().mockResolvedValue({ status: 'ok', data: 8 })
  Object.assign(commands, {
    changeTasks,
    deleteTasks,
    listProjects: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
    updateTask: vi.fn(),
  })
})

it('opens on a plain click, and picks with Ctrl and Shift over two lists', () => {
  render(<Page />)
  click(1)
  expect(useUIStore.getState().selectedTaskId).toBe(1)
  expect(picked()).toEqual([])
  click(4, { ctrlKey: true })
  expect(picked()).toEqual([1, 4]) // with the one that is open
  expect(useUIStore.getState().selectedTaskId).toBe(1)
  click(1)
  click(4, { shiftKey: true })
  expect(picked()).toEqual([1, 2, 3, 4])
  click(5)
  expect(picked()).toEqual([])
})

it('leaves out what is folded away', async () => {
  render(<Page />)
  key(2, 'ArrowLeft')
  click(1)
  click(4, { shiftKey: true })
  expect(picked()).toEqual([1, 2, 4])
  // A picked subtask that is folded away is let go of.
  key(2, 'ArrowRight')
  key(1, 'a', { ctrlKey: true })
  expect(picked()).toEqual([1, 2, 3, 4, 5])
  key(2, 'ArrowLeft')
  await act(() => Promise.resolve())
  expect(picked()).toEqual([1, 2, 4, 5])
})

it('extends by key, acts on all from a picked row, and on one from another', async () => {
  render(<Page />)
  key(1, 'ArrowDown', { shiftKey: true })
  fireEvent.keyDown(row(2), { key: 'ArrowDown', shiftKey: true })
  expect(picked()).toEqual([1, 2, 3])
  expect(row(3)).toHaveFocus()
  key(3, ' ')
  await waitFor(() =>
    expect(changeTasks.mock.calls).toEqual([
      [[1, 2, 3], { type: 'Done', done: true }],
    ])
  )
  expect(await screen.findByText('Finished 3 tasks')).toBeInTheDocument()
  const setDone = vi.fn().mockResolvedValue({ status: 'ok', data: null })
  Object.assign(commands, { setTaskDone: setDone })
  key(5, ' ')
  await waitFor(() => expect(setDone).toHaveBeenCalledWith(5, true))
  expect(changeTasks).toHaveBeenCalledOnce()
  key(5, 'Escape')
  expect(picked()).toEqual([])
})

it('plans all of them with one command, from the bar', async () => {
  render(<Page />)
  key(1, 'a', { ctrlKey: true })
  const bar = await screen.findByRole('toolbar', { name: '5 selected' })
  const button = (name: string) => within(bar).getByRole('button', { name })
  // A subtask is among them.
  expect(button('Project')).toHaveAttribute('aria-disabled', 'true')
  await act(() => new Promise(done => setTimeout(done, 20))) // today is asked
  fireEvent.click(button('Tomorrow'))
  await waitFor(() => expect(changeTasks).toHaveBeenCalled())
  expect(changeTasks.mock.calls).toEqual([
    [[1, 2, 3, 4, 5], { type: 'Plan', date: '2026-11-20' }],
  ])
  expect(
    await screen.findByText('Planned 5 tasks for tomorrow')
  ).toBeInTheDocument()
  expect(picked()).toHaveLength(5)
})

it('deletes all with one command and goes on to the row beside them', async () => {
  render(<Page />)
  click(4)
  click(5, { ctrlKey: true })
  key(5, 'Delete')
  await waitFor(() => expect(deleteTasks.mock.calls).toEqual([[[4, 5]]]))
  expect(row(3)).toHaveFocus()
  expect(useUIStore.getState().selectedTaskId).toBeNull()
})

it('has one menu for all, and lets go of them for the menu of another', async () => {
  render(<Page />)
  click(1)
  click(4, { ctrlKey: true })
  fireEvent.contextMenu(row(4))
  expect(
    await screen.findByRole('menuitem', { name: 'Delete 2 tasks' })
  ).toBeInTheDocument()
  expect(screen.queryByRole('menuitem', { name: 'Open details' })).toBeNull()
  fireEvent.contextMenu(row(5))
  expect(picked()).toEqual([])
})

it('ends when the page lists something else', () => {
  const { rerender } = render(<Page />)
  click(1)
  click(2, { ctrlKey: true })
  rerender(<Page of="done" />)
  expect(picked()).toEqual([])
})
