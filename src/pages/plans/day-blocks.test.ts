import { describe, expect, it } from 'vitest'
import type { HoursTask, TodayLine } from '@/lib/tauri-bindings'
import {
  dayBlocks,
  endOfDay,
  layOut,
  textBeside,
  type Block,
} from './day-blocks'

const task = (id: number, minutes: number, over: Partial<HoursTask> = {}) => ({
  id,
  title: `task ${id}`,
  minutes,
  startTime: null,
  projectId: null,
  done: false,
  ...over,
})

it('draws the projects first, then the other tasks', () => {
  const line = {
    projects: [
      {
        projectId: 1,
        name: 'Paper',
        color: 'red',
        minutes: 120,
        doneMinutes: 0,
      },
      {
        projectId: 2,
        name: 'Grant',
        color: 'blue',
        minutes: 0,
        doneMinutes: 30,
      },
    ],
    hours: {
      tasks: [
        task(3, 30, { projectId: 9 }),
        task(4, 90, { startTime: '14:00', done: true }),
      ],
    },
  } as TodayLine
  const blocks = dayBlocks(line, new Map([[9, 'green']]))
  expect(blocks.map(b => [b.label, b.minutes, b.color, b.done])).toEqual([
    ['Paper', 120, 'red', false],
    ['task 3', 30, 'green', false],
    ['14:00 task 4', 90, null, true],
  ])
})

describe('the drawing', () => {
  const block = (id: number, minutes: number, kind: Block['kind'] = 'task') =>
    ({ id, minutes, kind }) as Block

  it('puts short tasks together, but not one alone and no project', () => {
    const ids = (blocks: Block[]) =>
      layOut(blocks, 1, 22).map(d => [d.blocks.map(b => b.id), d.height])
    expect(
      ids([block(1, 5, 'project'), block(2, 10), block(3, 100), block(4, 20)])
    ).toEqual([
      [[1], 22],
      [[3], 100],
      [[2, 4], 30],
    ])
    expect(ids([block(1, 100), block(2, 10)])).toEqual([
      [[1], 100],
      [[2], 22],
    ])
  })

  it('finds where the time runs out, inside a block', () => {
    const drawn = layOut([block(1, 100), block(2, 100)], 1, 22)
    const end = (capacity: number | null) => endOfDay(drawn, capacity, 2, 16)
    expect(end(150)).toEqual({ top: 152, at: 1, within: 50 })
    expect(end(200)).toBeNull()
    expect(end(null)).toBeNull()
    // Near an edge it goes on the edge, not through a name.
    expect(end(108)).toEqual({ top: 101, at: 0, within: 100 })
    expect(end(190)).toEqual({ top: 203, at: 1, within: 100 })
  })

  it('keeps the name off the rule', () => {
    const text = (within: number, height: number) =>
      textBeside({ top: 0, at: 0, within }, height, 24, 40)
    expect(text(30, 200)).toEqual({ start: 30, room: 170, isBeside: false })
    expect(text(100, 200)).toEqual({ start: 0, room: 100, isBeside: false })
    expect(text(24, 24)).toEqual({ start: 0, room: 24, isBeside: true })
  })
})
