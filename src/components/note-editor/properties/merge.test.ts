import { describe, expect, it } from 'vitest'
import { added, merged, placeIn } from './merge'

describe('two changes of one value', () => {
  it.each([
    ['draft', 'draft x', 'my draft', 'my draft x'],
    ['draft', 'a draft', 'drafts', 'a drafts'],
    ['one two three', 'one 2 three', 'one two 3', 'one 2 3'],
    ['a', 'a', 'b', 'b'],
    ['a', 'b', 'a', 'b'],
    ['a', 'b', 'b', 'b'],
    ['draft', 'draft x', 'done', null],
    ['', 'x', 'y', null],
    ['draft', 'draft x', 'draft y', 'draft x y'],
    ['draft', 'draft x', 'my draft!', 'my draft x!'],
    ['one', 'two', 'three', null],
  ])('%s, %s and %s', (base, mine, theirs, both) => {
    expect(merged(base, mine, theirs)).toBe(both)
  })

  it('knows what is new, and where the cursor is', () => {
    expect(added('draft', 'draft two')).toBe('two')
    expect(added('draft two', 'draft')).toBe('')
    expect(placeIn(5, 'draft', 'my draft')).toBe(8)
    expect(placeIn(2, 'draft', 'draft x')).toBe(2)
    expect(placeIn(5, 'draft', 'done')).toBe(4)
    expect(placeIn(5, 'draft', 'my draft, or')).toBe(8)
  })
})
