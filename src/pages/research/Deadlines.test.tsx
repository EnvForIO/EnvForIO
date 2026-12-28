import { expect, it } from 'vitest'
import type { Deadline } from '@/lib/tauri-bindings'
import { fireEvent, render, screen } from '@/test/test-utils'
import { DeadlineList } from './Deadlines'

const deadline = (id: number): Deadline => ({
  kind: 'Project',
  id,
  title: `Project ${id}`,
  detail: '',
  date: '2027-01-21',
  daysLeft: 24,
})

it('shows eight until asked for all', () => {
  const ten = Array.from({ length: 10 }, (_, i) => deadline(i))
  render(<DeadlineList deadlines={ten} today="2026-12-28" />)
  expect(screen.getAllByText(/^Project/)).toHaveLength(8)
  fireEvent.click(screen.getByText('Show all 10'))
  expect(screen.getAllByText(/^Project/)).toHaveLength(10)
})

it('says once when it is, in words nearby', () => {
  const on = (date: string, daysLeft: number) => ({
    ...deadline(1),
    id: daysLeft,
    date,
    daysLeft,
  })
  render(
    <DeadlineList
      deadlines={[on('2026-12-25', -3), on('2026-12-29', 1), deadline(9)]}
      today="2026-12-28"
    />
  )
  expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual([
    'Project 1Dec 25',
    'Project 1Tomorrow',
    'Project 9Jan 21',
  ])
  // Red alone does not tell everybody.
  expect(screen.getByText('Dec 25')).toHaveAccessibleName(/3 days late/)
})
