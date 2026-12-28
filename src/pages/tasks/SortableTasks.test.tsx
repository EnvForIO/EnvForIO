import { describe, expect, it, vi } from 'vitest'
import { commands, type Task } from '@/lib/tauri-bindings'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { SortableTasks } from './SortableTasks'

const task = (id: number, title: string, parentId: number | null) =>
  ({
    id,
    title,
    parentId,
    parentTitle: parentId === null ? null : 'paper',
    note: '',
    isImportant: false,
    isPinned: false,
    dueDate: null,
    doneAt: null,
    sortOrder: id,
    projectId: null,
    moduleId: null,
    estimateMinutes: null,
    actualMinutes: null,
    scheduledDate: null,
    startTime: null,
    endTime: null,
    subtaskCount: parentId === null ? 2 : 0,
    subtasksDone: 0,
    createdAt: '2026-11-21T00:00:00Z',
    ideaId: null,
    startedAt: null,
  }) as Task

/** A drag carrying whatever types were set on it, as the browser does. */
function dataTransfer() {
  const data = new Map<string, string>()
  return {
    setData: (type: string, value: string) => data.set(type, value),
    get types() {
      return [...data.keys()]
    },
    effectAllowed: 'move',
  }
}

describe('SortableTasks', () => {
  it('drags a subtask among its siblings without moving its parent', async () => {
    const reorder = vi.fn().mockResolvedValue({ status: 'ok', data: null })
    Object.assign(commands, { reorderTasks: reorder })
    render(
      <SortableTasks
        tasks={[
          task(1, 'paper', null),
          task(2, 'intro', 1),
          task(3, 'method', 1),
        ]}
        view="Tasks"
      />
    )
    const row = (title: string) =>
      screen.getByText(title).closest('[draggable]') as HTMLElement

    const drag = dataTransfer()
    fireEvent.dragStart(row('method'), { dataTransfer: drag })
    fireEvent.dragOver(row('intro'), { dataTransfer: drag, clientY: -1 })
    fireEvent.drop(row('intro'), { dataTransfer: drag })

    await waitFor(() => expect(reorder).toHaveBeenCalledWith([3, 2]))
    expect(reorder).toHaveBeenCalledTimes(1)
  })

  it('is one Tab stop, with keys to move, tick and fold', async () => {
    const setDone = vi.fn().mockResolvedValue({ status: 'ok', data: 5 })
    Object.assign(commands, { setTaskDone: setDone })
    render(
      <SortableTasks
        tasks={[task(1, 'paper', null), task(2, 'intro', 1)]}
        view="Tasks"
      />
    )
    const row = (id: number) =>
      document.querySelector(`[data-task-row="${id}"]`) as HTMLElement
    const stops = () =>
      [...document.querySelectorAll<HTMLElement>('*')].filter(
        e => e.tabIndex === 0
      )
    const press = (key: string) =>
      fireEvent.keyDown(document.activeElement as Element, { key })

    expect(stops()).toEqual([row(1)])
    act(() => row(1).focus())
    press('ArrowDown')
    expect(row(2)).toHaveFocus()
    expect(stops()).toEqual([row(2)])
    press(' ')
    await waitFor(() => expect(setDone).toHaveBeenCalledWith(2, true))
    press('ArrowUp')
    press('ArrowLeft') // folds the subtask away
    expect(row(2)).toBeNull()

    // On a button inside the row they are that button's keys.
    fireEvent.keyDown(row(1).querySelector('input') as Element, { key: ' ' })
    expect(setDone).toHaveBeenCalledTimes(1)
  })

  it('deletes with the subtasks and goes on to the row after them', () => {
    Object.assign(commands, {
      deleteTask: vi.fn().mockResolvedValue({ status: 'ok', data: 7 }),
    })
    render(
      <SortableTasks
        tasks={[task(1, 'a', null), task(2, 'b', 1), task(3, 'c', null)]}
        view="Tasks"
      />
    )
    const row = (id: number) =>
      document.querySelector(`[data-task-row="${id}"]`) as HTMLElement
    act(() => row(1).focus())
    fireEvent.keyDown(row(1), { key: 'Delete' })
    expect(row(3)).toHaveFocus()
  })

  it('goes on to the next row when the one in use leaves', () => {
    const three = [1, 2, 3].map(id => task(id, `t${id}`, null))
    const { rerender } = render(<SortableTasks tasks={three} view="Tasks" />)
    const row = (id: number) =>
      document.querySelector(`[data-task-row="${id}"]`) as HTMLElement
    act(() => row(2).focus())
    rerender(
      <SortableTasks tasks={three.filter(x => x.id !== 2)} view="Tasks" />
    )
    expect(row(3)).toHaveFocus()
  })
})
