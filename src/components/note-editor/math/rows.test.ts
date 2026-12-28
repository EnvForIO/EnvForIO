import { describe, expect, it } from 'vitest'
import { rowBreak } from './rows'

const enter = (before: string, after: string, block: boolean) => {
  const row = rowBreak(before, after, block)
  if (!row) return null
  const head = before.slice(0, before.length - row.before)
  return head + row.insert + after.slice(row.after)
}

describe('rowBreak', () => {
  it('starts a row with the same columns', () => {
    expect(enter('\\begin{pmatrix} a & b', ' \\end{pmatrix}', false)).toBe(
      '\\begin{pmatrix} a & b \\\\ □ & □ \\end{pmatrix}'
    )
    expect(enter('\\begin{aligned}\nx &= 1', '\n\\end{aligned}', true)).toBe(
      '\\begin{aligned}\nx &= 1 \\\\\n□ &= □\n\\end{aligned}'
    )
  })

  it('leaves from an empty row', () => {
    const before = '\\begin{aligned}\nx &= 1 \\\\\n'
    expect(enter(before, ' &= \n\\end{aligned}', true)).toBe(
      '\\begin{aligned}\nx &= 1\n\\end{aligned}□'
    )
  })

  it('does nothing outside a matrix', () => {
    expect(rowBreak('x', '', true)).toBeNull()
    expect(rowBreak('\\begin{cases} a \\end{cases}', '', true)).toBeNull()
  })
})
