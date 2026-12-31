import { expect, it } from 'vitest'
import { layOut, MOST_ROWS, type Measure } from './layout'

/** Every sign is 10 px wide, a Chinese one 20. */
const measure: Measure = text =>
  [...text].reduce(
    (sum, sign) => sum + (/[\u3000-\uffff]/.test(sign) ? 20 : 10),
    0
  )
const plain = { title: '', hasNumbers: false, isTinted: false }
const code = (...lines: string[]) => lines.map(text => [{ text, style: null }])
const rows = (...lines: string[]) =>
  layOut(code(...lines), 1, plain, measure)?.rows.map(row =>
    row.parts.map(({ x, text }) => [x / 10, text])
  )

it('puts every word where it stands, with tabs of four columns', () => {
  expect(rows('a = b', '\tx\ty', '  \tz', '')).toEqual([
    [
      [0, 'a'],
      [2, '='],
      [4, 'b'],
    ],
    [
      [4, 'x'],
      [8, 'y'],
    ],
    [[4, 'z']],
    [],
  ])
})

it('goes on below after 100 columns, further in', () => {
  expect(rows(`  ${'a'.repeat(60)} ${'b'.repeat(50)}`)).toEqual([
    [[2, 'a'.repeat(60)]],
    [[6, 'b'.repeat(50)]],
  ])
})

it('breaks Chinese anywhere but before a comma, and what is too long', () => {
  // 51 signs of two columns: the comma stays on the first row.
  const chinese = rows(`${'字'.repeat(50)}，${'字'.repeat(3)}`)
  expect(chinese).toEqual([[[0, `${'字'.repeat(50)}，`]], [[4, '字字字']]])
  const long = rows('x'.repeat(250))
  expect(long?.map(([part]) => String(part?.[1]).length)).toEqual([100, 96, 54])
})

it('never parts an emoji', () => {
  const family = '👩‍👩‍👧'
  const all = rows(family.repeat(40))
  expect(
    all?.flat().every(([, text]) => String(text).length % family.length === 0)
  ).toBe(true)
})

it('numbers the lines, not the rows', () => {
  const plan = layOut(
    code('a', 'x'.repeat(150), 'b'),
    9,
    { ...plain, hasNumbers: true },
    measure
  )
  expect(plan?.rows.map(row => row.number)).toEqual([9, 10, null, 11])
})

it('makes room for a title, and shortens one that is wider than the code can be', () => {
  const small = layOut(code('a'), 1, plain, measure)
  const named = layOut(code('a'), 1, { ...plain, title: ' t.py ' }, measure)
  expect(named?.title).toBe('t.py')
  expect(named?.height).toBeGreaterThan(small?.height ?? 0)
  const long = layOut(
    code('a'),
    1,
    { ...plain, title: 'n'.repeat(200) },
    measure
  )
  expect(long?.title).toBe(`${'n'.repeat(99)}…`)
})

it('says when there is too much for one picture', () => {
  const many = (n: number) =>
    layOut(code(...Array<string>(n).fill('a')), 1, plain, measure)
  expect(many(MOST_ROWS)?.rows).toHaveLength(MOST_ROWS)
  expect(many(MOST_ROWS + 1)).toBeNull()
  expect(layOut(code('x'.repeat(1_000_000)), 1, plain, measure)).toBeNull()
})
