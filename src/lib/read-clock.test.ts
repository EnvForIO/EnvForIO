import { expect, it } from 'vitest'
import cases from '../../src-tauri/src/domain/clock_cases.json'
import { readClock } from './read-clock'

it('reads and refuses what Rust does', () => {
  for (const [typed, clock] of Object.entries(cases.accepted))
    expect([typed, readClock(typed)]).toEqual([typed, clock])
  for (const typed of cases.refused)
    expect([typed, readClock(typed)]).toEqual([typed, null])
})
