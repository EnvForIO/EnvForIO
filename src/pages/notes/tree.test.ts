import { expect, it } from 'vitest'
import { childrenByFolder, foldersAbove, visibleRows } from './tree'

const tree = {
  folders: ['b', 'b/deep', 'a'],
  notes: ['Note 10.md', 'Note 2.md', 'b/x.md', 'b/deep/y.md'],
}

it('lists folders first and counts as people do', () => {
  const rows = visibleRows(childrenByFolder(tree), new Set())
  expect(rows.map(row => row.name)).toEqual(['a', 'b', 'Note 2', 'Note 10'])
})

it('shows what is in open folders, below them', () => {
  const rows = visibleRows(childrenByFolder(tree), new Set(['b', 'b/deep']))
  expect(rows.map(row => `${row.depth} ${row.path}`)).toEqual([
    '0 a',
    '0 b',
    '1 b/deep',
    '2 b/deep/y.md',
    '1 b/x.md',
    '0 Note 2.md',
    '0 Note 10.md',
  ])
})

it('knows the folders above a note', () => {
  expect(foldersAbove('b/deep/y.md')).toEqual(['b/deep', 'b'])
  expect(foldersAbove('x.md')).toEqual([])
})
