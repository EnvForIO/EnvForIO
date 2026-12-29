import { expect, it } from 'vitest'
import {
  around,
  finder,
  foldersOf,
  isLoose,
  linksOf,
  only,
  webOf,
} from './model'
import { rowsOf, type Row } from './rows'
import { graphOf } from './test-graph'

const web = webOf(
  graphOf(
    ['Alone'],
    [
      'A > B',
      'B > A',
      'A > idea:1',
      'C > A',
      'C > D',
      'D > E',
      'a/README > B',
      'b/README > B',
    ]
  )
)
const names = (things: { name: string }[]) => things.map(t => t.name).join(' ')
const thing = (name: string) => {
  const found = web.things.find(t => t.name === name)
  if (!found) throw new Error(name)
  return found
}

it('counts links on what is shown', () => {
  expect(thing('A')).toMatchObject({ to: 2, from: 2 })
  expect(web.things.filter(isLoose).map(t => t.name)).toEqual(['Alone'])
  const notes = only(web, t => t.kind === 'note')
  expect(notes.things.find(t => t.name === 'A')).toMatchObject({ to: 1 })
  expect(only(web, () => true)).toBe(web)
})

it('takes what is one or two steps away, whichever way the links go', () => {
  const near = (steps: number) =>
    names(around(web, 'note:A.md', steps).things).split(' ')
  expect(near(1)[0]).toBe('A')
  expect(near(1).sort()).toEqual(['1', 'A', 'B', 'C', 'idea'])
  expect(near(2)).toContain('D')
  expect(near(2)).not.toContain('E')
  expect(near(2)).not.toContain('Alone')
})

it('tells notes of one name apart by the end of their folder', () => {
  const { things } = webOf(
    graphOf(['x/a/N', 'y/a/N', 'y/b/N', 'N', 'y/b/Other', 'idea:1'], [])
  )
  const ends = foldersOf(things, true)
  expect(things.map(t => ends.get(t.id) ?? '')).toEqual([
    'x/a',
    'y/a',
    'b',
    '',
    '',
    '',
  ])
  expect(foldersOf(things).get('note:y/b/N.md')).toBe('y/b')
})

it('finds names with every word, in any order', () => {
  expect(finder('  ')).toBeNull()
  expect(web.things.filter(finder('READ me') ?? (() => true))).toHaveLength(2)
  expect(web.things.filter(finder('read x') ?? (() => true))).toHaveLength(0)
})

const said = (rows: Row[]) =>
  rows.map(row =>
    'group' in row ? `[${row.group}]` : row.thing.name + row.where
  )

it('lists everything, most links first, with the folder where names repeat', () => {
  const rows = said(rowsOf(web, null, 'links', null))
  expect(rows.slice(0, 2)).toEqual(['A', 'B'])
  expect(rows).toEqual(expect.arrayContaining(['READMEa', 'READMEb']))
  expect(linksOf(thing('A'))).toBe(4)
  expect(said(rowsOf(web, null, 'name', null))[0]).toBe('A')
})

it('says in groups how things around one are linked to it', () => {
  const part = around(web, 'note:A.md', 2)
  expect(said(rowsOf(part, 'note:A.md', 'name', null))).toEqual([
    'A',
    '[to]',
    'idea 1',
    '[from]',
    'C',
    '[both]',
    'B',
    '[far]',
    'D',
    'READMEa',
    'READMEb',
  ])
})
