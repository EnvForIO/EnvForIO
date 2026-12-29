import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { RunCode } from '@/lib/tauri-bindings'
import { changesText, codeText, readText } from './run-code'

const t = i18n.t.bind(i18n)
const MIN = 60_000
const start = new Date(2026, 0, 5, 14, 0).getTime()

const code = (change: Partial<RunCode> = {}): RunCode => ({
  folder: '/home/me/seg',
  commit: '9f3c2ab41d0e7c5582aa0b1c2d3e4f5061728394',
  branch: 'main',
  changed: 3,
  readAt: start,
  ...change,
})

it('says commit, branch and changes, and nothing it does not know', () => {
  const said = (change?: Partial<RunCode>) => codeText(code(change), start, t)
  expect(said()).toBe('9f3c2ab on main, 3 files changed')
  expect(said({ changed: 1 })).toBe('9f3c2ab on main, 1 file changed')
  expect(said({ changed: 0, branch: null })).toBe('9f3c2ab')
  expect(said({ changed: null })).toBe('9f3c2ab on main, changes not known')
  expect(said({ changed: 0 })).toBe('9f3c2ab on main')
  expect(said({ branch: 'x'.repeat(40), changed: 0 })).toHaveLength(39)
  expect(changesText(code({ changed: null }), t)).toMatch(/^Not known/)
})

it('says when it was read as soon as that was not at the start', () => {
  const at = (minutes: number) => code({ readAt: start + minutes * MIN })
  expect(codeText(at(4), start, t)).not.toMatch('as of')
  expect(codeText(at(65), start, t)).toMatch(/, as of .*15:05$/)
  expect(codeText(at(0), start, t, true)).toMatch(/, as of .*14:00$/)

  expect(readText(at(0), start, t)).toMatch(
    /^EnvForIO read this when the run started/
  )
  // A clock set back in between is no time after the start.
  expect(readText(at(-9), start, t)).toMatch(
    /^EnvForIO read this when the run started/
  )
  expect(readText(at(65), start, t)).toMatch(/read this 1h 05m after .*15:05/)
})

it('writes thousands as the rest of the app does', () => {
  const code = {
    commit: 'a'.repeat(40),
    branch: 'main',
    folder: '/x',
    changed: 12345,
    readAt: 0,
  }
  expect(codeText(code, 0, i18n.t.bind(i18n))).toContain('12,345 files changed')
})
