import { expect, it } from 'vitest'
import { folderOf, isWithin, movedPath, noteName } from './note-path'

it('takes paths apart', () => {
  expect(folderOf('a/b/n.md')).toBe('a/b')
  expect(folderOf('n.md')).toBe('')
  expect(noteName('a/b/v1.2.md')).toBe('v1.2')
  expect(noteName('a/b')).toBe('b')
  expect(isWithin('ab/n.md', 'a')).toBe(false)
  expect(isWithin('a/n.md', 'a')).toBe(true)
})

it('follows a move', () => {
  expect(movedPath('a/b/n.md', 'a/b', 'c')).toBe('c/n.md')
  expect(movedPath('a/bc/n.md', 'a/b', 'c')).toBe('a/bc/n.md')
})
