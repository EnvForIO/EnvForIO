import { expect, it } from 'vitest'
import type { Task } from '@/lib/tauri-bindings'
import { inColumn } from './board'

it('has the order of the list: phase by phase, then the others', () => {
  const task = (id: number, moduleId: number | null, over = {}) =>
    ({
      id,
      moduleId,
      parentId: null,
      doneAt: null,
      startedAt: null,
      ...over,
    }) as Task
  const tasks = [
    task(1, null),
    task(2, 20),
    task(3, 10),
    task(4, 10, { parentId: 3 }),
    task(5, 10, { doneAt: '2' }),
    task(6, 20, { doneAt: '3' }),
    task(7, 10),
  ]
  const ids = (stage: 'Todo' | 'Done') =>
    inColumn(tasks, [{ id: 10 }, { id: 20 }], stage).map(t => t.id)
  expect(ids('Todo')).toEqual([3, 7, 2, 1])
  expect(ids('Done')).toEqual([6, 5])
})
