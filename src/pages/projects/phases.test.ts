import { describe, expect, it } from 'vitest'
import type { Module, ProjectTemplate } from '@/lib/tauri-bindings'
import { defaultPhases, localDay, movePhases } from './phases'

const conference: ProjectTemplate = {
  id: 'conference',
  phases: [
    { name: 'Experiments', daysBefore: 21 },
    { name: 'Writing', daysBefore: 7 },
    { name: 'Revise and submit', daysBefore: 0 },
  ],
}

describe('default phases', () => {
  it('dates phases back from the deadline, like the Rust side', () => {
    const phases = defaultPhases(conference, {
      startDate: '2026-11-20',
      deadline: '2026-12-20',
    })
    expect(phases.map(p => [p.name, p.endDate])).toEqual([
      ['Experiments', '2026-11-29'],
      ['Writing', '2026-12-13'],
      ['Revise and submit', '2026-12-20'],
    ])
    expect(phases.every(p => p.budget === null)).toBe(true)
  })

  it('leaves out dates before the start, or without a deadline', () => {
    const soon = defaultPhases(conference, {
      startDate: '2026-12-01',
      deadline: '2026-12-10',
    })
    expect(soon.map(p => p.endDate)).toEqual([null, '2026-12-03', '2026-12-10'])
    const open = defaultPhases(conference, { startDate: null, deadline: null })
    expect(open.map(p => p.endDate)).toEqual([null, null, null])
    expect(
      defaultPhases(undefined, { startDate: null, deadline: null })
    ).toEqual([])
  })

  it('crosses month ends', () => {
    const [first] = defaultPhases(conference, {
      startDate: null,
      deadline: '2027-01-05',
    })
    expect(first?.endDate).toBe('2026-12-15')
  })

  it('gives a moment its local day', () => {
    expect(localDay(new Date(2026, 4, 15, 23, 59).getTime())).toBe('2026-05-15')
  })
})

describe('phases when the deadline moves', () => {
  const phase = (id: number, endDate: string | null): Module => ({
    id,
    projectId: 1,
    name: `P${id}`,
    sortOrder: id,
    endDate,
    budgetMinutes: null,
  })
  const ends = (after: string | null) =>
    movePhases(
      [phase(1, '2026-12-20'), phase(2, '2026-12-30'), phase(3, '2027-01-26')],
      '2027-01-28',
      after,
      '2026-12-28'
    ).map(p => [p.id, p.endDate])

  it('go by the same days, but not into the past, and not once over', () => {
    expect(ends('2027-01-21')).toEqual([
      [2, '2026-12-28'],
      [3, '2027-01-19'],
    ])
    expect(ends('2027-01-30')).toEqual([
      [2, '2027-01-01'],
      [3, '2027-01-28'],
    ])
    expect(ends('2027-01-28')).toEqual([])
    expect(ends(null)).toEqual([])
  })
})
