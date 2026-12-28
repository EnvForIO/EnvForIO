import { expect, it } from 'vitest'
import {
  bylineOf,
  labelOf,
  labelOrder,
  labelWidth,
  neighbours,
  ownershipOf,
  shadeOf,
  sorted,
  yearsOf,
} from './model'
import { paper } from './test-map'

const near = [
  { paper: paper('W1', { year: 2015, cited: 5 }), closeness: 1 },
  { paper: paper('W2', { year: null, cited: 900 }), closeness: 0.5 },
  { paper: paper('W3', { year: 2022, cited: 70 }), closeness: 0.2 },
]
const ids = (list: typeof near) => list.map(n => n.paper.workId)

it('sorts by closeness, year or citations, unknown years last', () => {
  expect(ids(sorted(near, 'closeness'))).toEqual(['W1', 'W2', 'W3'])
  expect(ids(sorted(near, 'year'))).toEqual(['W3', 'W1', 'W2'])
  expect(ids(sorted(near, 'cited'))).toEqual(['W2', 'W3', 'W1'])
})

it('names papers, also incomplete ones', () => {
  expect(labelOf(paper('W1'))).toBe('Lovelace, 2020')
  expect(bylineOf(paper('W1'))).toBe('Lovelace et al., 2020, Leaves')
  expect(labelOf(paper('W1', { authors: [], year: null }))).toBe('Paper W1')
})

it('writes long and Chinese names so that they fit', () => {
  const by = (name: string) => labelOf(paper('W1', { authors: [name] }))
  expect(by('王 小明')).toBe('王 小明, 2020')
  expect(by('Ada Wolfeschlegelsteinhausenberger')).toBe(
    'Wolfeschlegelsteinh…, 2020'
  )
  expect(labelWidth('王小明')).toBeGreaterThan(labelWidth('Wan'))
})

it('labels the centre, own papers and the most cited first', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    paper: paper(`W${i + 1}`, { cited: i }),
    closeness: 1,
  }))
  const content = {
    centre: paper('W0'),
    near: many,
    links: [],
    earlier: [],
    later: [],
  }
  const own = { paperId: 1, zoteroKey: null, hasNotes: true }
  const { ids, always } = labelOrder(content, [{ ...own, workId: 'W2' }])
  expect(ids.slice(0, 3)).toEqual(['W0', 'W2', 'W12'])
  expect([always, ids.length]).toEqual([10, 13])
})

it('finds neighbours and own papers', () => {
  const links = [
    { a: 'W1', b: 'W2', weight: 1 },
    { a: 'W3', b: 'W1', weight: 1 },
    { a: 'W2', b: 'W4', weight: 1 },
  ]
  expect([...neighbours(links, 'W1')]).toEqual(['W1', 'W2', 'W3'])

  const own = { paperId: 1, zoteroKey: null }
  const owned = [
    { ...own, workId: 'W1', hasNotes: false },
    { ...own, workId: 'W2', hasNotes: true },
  ]
  expect(['W1', 'W2', 'W3'].map(id => ownershipOf(owned, id))).toEqual([
    'library',
    'notes',
    'none',
  ])
})

it('shades from the oldest to the newest', () => {
  const content = {
    centre: paper('W0'),
    near,
    links: [],
    earlier: [],
    later: [],
  }
  const years = yearsOf(content)
  expect(years).toEqual({ from: 2015, to: 2022 })
  expect(shadeOf(2022, years)).toContain('100%')
  expect(shadeOf(1990, years)).toContain(' 0%')
  expect(shadeOf(null, years)).toBe('var(--muted-foreground)')
})
