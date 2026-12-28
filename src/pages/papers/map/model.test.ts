import { expect, it } from 'vitest'
import {
  citations,
  labelOf,
  labelOrder,
  sorted,
  targetOf,
  yearsOf,
} from './model'
import { mapOf, paper } from './test-map'

const papers = [
  paper('A', { citedHere: 0, year: 2010 }),
  paper('B', { citedHere: 9, year: null }),
  paper('C', { citedHere: 3, year: 2024, hasNotes: true }),
]
const ids = (list: { id: string }[]) => list.map(p => p.id).join('')

it('sorts by closeness, year and citations', () => {
  expect(ids(sorted(papers, 'closeness'))).toBe('ABC')
  expect(ids(sorted(papers, 'year'))).toBe('CAB')
  expect(ids(sorted(papers, 'citedHere'))).toBe('BCA')
})

it.each([
  ['nnU-Net: a self-configuring method for segmentation', ['nnU-Net']],
  ['Graph attention networks', ['Graph attention networks']],
  [
    'Statistical-physics-based reconstruction in compressed sensing',
    ['Statistical-physics-based', 'reconstruction…'],
  ],
  [
    'Trust region policy optimisation in multi-agent reinforcement learning',
    ['Trust region policy', 'optimisation…'],
  ],
  // What stands before this colon is no name, but half a sentence.
  [
    'Linear convergence of natural policy gradient methods with softmax: a proof',
    ['Linear convergence of', 'natural policy gradient…'],
  ],
  [
    '量子計算における誤り訂正符号の研究動向と今後の課題について',
    ['量子計算における誤り訂正', '符号の研究動向と今後の課…'],
  ],
  ['', []],
])('labels a paper by its title: %s', (title, lines) => {
  expect(labelOf(paper('A', { title }))).toEqual(lines)
})

it('always labels the centre, papers with notes and the most cited', () => {
  expect(labelOrder(mapOf(papers))).toEqual({ ids: ['A', 'C', 'B'], always: 3 })
  const [, ...rest] = papers
  const folder = mapOf(
    [...rest, paper('D', { citedHere: 0 }), paper('E', { citedHere: 0 })],
    [{ a: 'B', b: 'E', weight: 0.2, cites: false }],
    false
  )
  expect(labelOrder(folder)).toEqual({ ids: ['C', 'B', 'E'], always: 2 })
})

it('tells who cites a paper from whom it cites', () => {
  const line = (a: string, b: string, cites: boolean) => ({
    a,
    b,
    cites,
    weight: 0.5,
  })
  const map = mapOf(papers, [
    line('A', 'B', true),
    line('C', 'A', true),
    line('B', 'C', false),
  ])
  const { cites, citedBy } = citations(map, 'A')
  expect([ids(cites), ids(citedBy)]).toEqual(['B', 'C'])
  expect(citations(map, 'B').cites).toEqual([])
})

it('names a row of the Library as the backend does', () => {
  expect(targetOf('paper-12')).toEqual({ paper: 12 })
  expect(targetOf('7/ABCD2345')).toEqual({ item: '7/ABCD2345' })
})

it('spans the years, without a single very old paper', () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    paper(`${i}`, { year: i === 0 ? 1905 : 2000 + (i % 20) })
  )
  expect(yearsOf(many)).toEqual({ from: 2000, to: 2019 })
  expect(yearsOf([paper('A', { year: null })])).toBeNull()
})
