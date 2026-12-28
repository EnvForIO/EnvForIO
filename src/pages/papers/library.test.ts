import { describe, expect, it } from 'vitest'
import type { Paper, ZoteroCollection, ZoteroItem } from '@/lib/tauri-bindings'
import {
  bestMatches,
  collectionLines,
  inView,
  libraryRows,
  search,
  sorted,
} from './library'
import { NOTHING, only, select } from '@/lib/selection'

const item = (key: string, title: string, more: Partial<ZoteroItem> = {}) =>
  ({
    key,
    title,
    authors: [],
    year: 2020,
    venue: '',
    doi: null,
    arxivId: null,
    citationKey: null,
    hasPdf: false,
    addedAt: '2026-01-01T00:00:00Z',
    paperId: null,
    library: 0,
    copyOf: null,
    fileType: null,
    ...more,
  }) as ZoteroItem

const paper = (id: number, title: string, more: Partial<Paper> = {}) =>
  ({
    id,
    title,
    authors: [],
    year: null,
    venue: '',
    doi: null,
    arxivId: null,
    status: 'ToRead',
    createdAt: '2026-06-01T00:00:00+08:00',
    ...more,
  }) as Paper

const titles = (rows: { title: string }[]) => rows.map(r => r.title)

const ROWS = libraryRows(
  [
    item('A', 'Roots', { authors: ['Ada Müller'], paperId: 1 }),
    item('B', 'Stems', { addedAt: '2026-09-01T00:00:00Z' }),
  ],
  [paper(1, 'Roots', { status: 'Read' }), paper(2, 'By hand')]
)

describe('the list', () => {
  it('has each paper once, last added first', () => {
    expect(titles(ROWS)).toEqual(['Stems', 'By hand', 'Roots'])
    expect(ROWS[2]?.paper?.status).toBe('Read')
  })

  it('can be in another order, what has no year or author last', () => {
    const rows = libraryRows(
      [
        item('A', 'the Zebra', { authors: ['Ada Müller'], year: 2020 }),
        item('B', 'Ants', { authors: ['Zoe Adams'], year: 2024 }),
        item('C', '"Bees"'),
      ],
      []
    )
    expect(titles(sorted(rows, 'year'))[0]).toBe('Ants')
    expect(titles(sorted(rows, 'year'))[2]).toBe('"Bees"')
    expect(titles(sorted(rows, 'author'))).toEqual([
      'Ants',
      'the Zebra',
      '"Bees"',
    ])
    expect(titles(sorted(rows, 'title'))).toEqual([
      'Ants',
      '"Bees"',
      'the Zebra',
    ])
  })

  it('shows a part of the library', () => {
    const none = new Set<string>()
    expect(titles(inView(ROWS, { kind: 'own' }, none))).toEqual(['By hand'])
    expect(
      titles(inView(ROWS, { kind: 'status', status: 'Read' }, none))
    ).toEqual(['Roots'])
    expect(
      titles(inView(ROWS, { kind: 'collection', key: 'C' }, new Set(['B'])))
    ).toEqual(['Stems'])
  })

  it('shows a copy only in its library, unless it is another paper here', () => {
    const none = new Set<string>()
    const copy = { library: 7, copyOf: 'A' }
    const rows = (mine: number | null, theirs: number | null) =>
      libraryRows(
        [
          item('A', 'Mine', { paperId: mine }),
          item('7/A', 'Theirs', { ...copy, paperId: theirs }),
        ],
        [paper(1, 'x'), paper(2, 'y')]
      )
    const all = (r: ReturnType<typeof rows>) =>
      titles(
        inView(r, { kind: 'all' }, none).filter(row => row.library !== null)
      )
    expect(all(rows(1, 1))).toEqual(['Mine'])
    expect(
      titles(inView(rows(1, 1), { kind: 'library', id: 7 }, none))
    ).toEqual(['Theirs'])
    expect(all(rows(1, 2)).sort()).toEqual(['Mine', 'Theirs'])
  })

  it('finds every word, in any order and without accents', () => {
    expect(titles(search(ROWS, '2020 muller'))).toEqual(['Roots'])
    expect(titles(search(ROWS, 'MÜLLER'))).toEqual(['Roots'])
    expect(search(ROWS, 'muller stems')).toEqual([])
    expect(search(ROWS, '  ')).toBe(ROWS)
  })

  it('offers titles that start with what was typed first', () => {
    const rows = libraryRows(
      [
        item('A', 'On attention', { addedAt: '2026-03-01T00:00:00Z' }),
        item('B', 'Attention is all'),
        item('C', 'Other', { authors: ['A. Attention'] }),
      ],
      []
    )
    expect(titles(bestMatches(rows, 'attention', 2))).toEqual([
      'Attention is all',
      'On attention',
    ])
  })
})

it('puts collections under their parents, only when open', () => {
  const all = [
    { key: 'S', name: 'Ch. 1', parent: 'T', itemCount: 1 },
    { key: 'T', name: 'Thesis', parent: null, itemCount: 1 },
  ] as ZoteroCollection[]
  const shown = (expanded: string[]) =>
    collectionLines(all, expanded).map(l => [l.collection.name, l.depth])
  expect(shown([])).toEqual([['Thesis', 0]])
  expect(shown(['T'])).toEqual([
    ['Thesis', 0],
    ['Ch. 1', 1],
  ])
})

it('selects one, more, and a range from the last click', () => {
  const all = ['a', 'b', 'c', 'd']
  const b = select(NOTHING, all, 'b', 'range') // nothing to start from
  expect(b).toEqual(only('b'))
  expect(select(b, all, 'd', 'range').ids).toEqual(['b', 'c', 'd'])
  const up = select(select(b, all, 'd', 'range'), all, 'a', 'range')
  expect(up.ids).toEqual(['a', 'b'])
  const two = select(b, all, 'd', 'toggle')
  expect(two.ids).toEqual(['b', 'd'])
  expect(select(two, all, 'b', 'toggle').ids).toEqual(['d'])
})
