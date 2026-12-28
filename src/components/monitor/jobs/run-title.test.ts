import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { roughly, runTitle, shortText } from './run-title'

const t = i18n.t.bind(i18n)
const HOUR = 3_600_000

describe('what a run is called', () => {
  const run = {
    name: 'train.py',
    startedAt: new Date().setHours(14, 5, 0, 0),
  }

  it('is what it tests, if the user said so', () => {
    expect(runTitle({ ...run, aim: 'Per-class threshold, seed 3' }, t)).toBe(
      'Per-class threshold, seed 3'
    )
  })

  it('else its script and its start', () => {
    expect(runTitle({ ...run, aim: '' }, t)).toMatch(
      /^train\.py, started \D*\d*\D*14:05/
    )
  })
})

describe('an unusually short run', () => {
  it('is set beside the usual length', () => {
    expect(shortText({ runs: 4, usualMs: 7.1 * HOUR }, t)).toBe(
      'Unusually short, usually about 7h (last 4 runs)'
    )
  })

  it.each([
    [40.4 * 60_000, '40 min'],
    [2.4 * HOUR, '2.5h'],
    [31.6 * HOUR, '32h'],
    [75 * HOUR, '3 days'],
  ])('names it roughly', (ms, text) => {
    expect(roughly(ms, t)).toBe(text)
  })
})
