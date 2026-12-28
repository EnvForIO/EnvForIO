import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { IcsItem, IcsPreview } from '@/lib/tauri-bindings'
import { AsTasks } from './AsTasks'

const { put } = vi.hoisted(() => ({ put: vi.fn() }))
vi.mock('@/api/calendars', () => ({
  usePutEventTasks: () => ({ mutate: put, isPending: false }),
}))
vi.mock('@/hooks/use-undo-toast', () => ({ useUndoAndTell: () => vi.fn() }))

const item = (key: string, more: Partial<IcsItem> = {}): IcsItem => ({
  key,
  title: key,
  location: '',
  description: '',
  meeting: null,
  startMs: 1_800_000_000_000,
  endMs: 1_800_003_600_000,
  dueMs: null,
  allDay: false,
  isTodo: false,
  taskId: null,
  ...more,
})
const show = (items: IcsItem[]) =>
  render(
    <AsTasks preview={{ name: 'Work', items, leftOut: 0 } as IcsPreview} />
  )
const boxes = () =>
  screen.getAllByRole('checkbox').map(box => box.dataset.state === 'checked')

beforeEach(() => put.mockClear())

it('picks the few new ones, and adds what is picked', () => {
  show([item('Talk'), item('Old', { taskId: 7 }), item('Party')])
  expect(boxes()).toEqual([true, false, true])
  fireEvent.click(screen.getByText('Party'))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 task' }))
  const [tasks] = put.mock.calls[0] as [{ key: string; minutes: number }[]]
  expect(tasks).toHaveLength(1)
  expect(tasks[0]).toMatchObject({ key: 'Talk', minutes: 60 })
})

it('leaves many events to pick, but takes to-dos', () => {
  const many = Array.from({ length: 11 }, (_, i) => item(`e${i}`))
  show([item('Report', { isTodo: true }), ...many])
  expect(boxes().filter(Boolean)).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
  expect(boxes().every(Boolean)).toBe(true)
})
