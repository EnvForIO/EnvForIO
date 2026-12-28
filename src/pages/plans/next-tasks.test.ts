import { describe, expect, it } from 'vitest'
import type { Limit, Module, Task } from '@/lib/tauri-bindings'
import { nextTasks } from './next-tasks'

const TODAY = '2026-12-28'
const module = (id: number, name: string, endDate: string | null) =>
  ({ id, name, endDate }) as Module
const modules = [
  module(1, 'Method', '2027-01-10'),
  module(2, 'Writing', '2027-02-01'),
  module(3, 'Ideas', null),
]
const task = (id: number, moduleId: number | null, over: Partial<Task> = {}) =>
  ({
    id,
    moduleId,
    parentId: null,
    doneAt: null,
    scheduledDate: null,
    dueDate: null,
    ...over,
  }) as Task

const next = (limit: Limit, tasks: Task[]) => {
  const {
    tasks: found,
    module,
    empty,
  } = nextTasks(limit, tasks, modules, TODAY)
  return { ids: found.map(t => t.id), module: module?.id ?? null, empty }
}
const method: Limit = { kind: 'Phase', name: 'Method', date: '2027-01-10' }

describe('nextTasks', () => {
  it('takes the next open tasks of the phase, without those for today', () => {
    const tasks = [
      task(1, 1, { doneAt: 'x' }),
      task(2, 1, { scheduledDate: TODAY }),
      task(3, 1),
      task(4, 2),
      task(5, 1, { parentId: 3 }),
      task(6, 1),
      task(7, 1),
      task(8, 1),
    ]
    tasks.splice(2, 0, task(9, 1, { dueDate: '2026-12-27' })) // overdue
    expect(next(method, tasks)).toEqual({
      ids: [3, 6, 7],
      module: 1,
      empty: false,
    })
  })

  it('tells nothing to do from all of it being in My Day', () => {
    expect(next(method, [task(1, 2)])).toMatchObject({ ids: [], empty: true })
    expect(next(method, [task(1, 1, { scheduledDate: TODAY })])).toMatchObject({
      ids: [],
      empty: false,
    })
  })

  it('goes on with the phase of a task that is due', () => {
    const due: Limit = { kind: 'Due', name: '', date: '2026-12-29' }
    const tasks = [
      task(1, 1),
      task(2, 1, { dueDate: '2026-12-29' }),
      task(3, 2),
    ]
    expect(next(due, tasks).ids).toEqual([2, 1])
  })

  it('takes what is in no dated phase for the deadline', () => {
    const deadline: Limit = { kind: 'Deadline', name: '', date: '2027-03-01' }
    expect(next(deadline, [task(1, 1), task(2, 3), task(3, null)])).toEqual({
      ids: [2, 3],
      module: null,
      empty: false,
    })
  })
})
