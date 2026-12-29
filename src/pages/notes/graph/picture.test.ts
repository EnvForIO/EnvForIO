import { expect, it } from 'vitest'
import { finder, webOf } from './model'
import { pictureOf } from './picture'
import { graphOf } from './test-graph'

const web = webOf(
  graphOf(
    ['Alone'],
    ['Hub > A', 'Hub > B', 'Hub > C', 'A > Hub', 'A > missing:x']
  )
)
const places = new Map(
  web.things.map((thing, i) => [thing.id, { id: thing.id, x: i, y: 0, r: 5 }])
)
const draw = (search = '') =>
  pictureOf(web, places, null, finder(search), thing => thing.name)

it('draws one line for links both ways, and what is not there yet hollow', () => {
  const { dots, lines } = draw()
  expect(lines).toHaveLength(4)
  expect(dots.filter(d => d.isHollow).map(d => d.id)).toEqual(['missing:x'])
  expect(dots.find(d => d.id === 'note:Alone.md')?.rest).toBeLessThan(1)
})

it('says the folder only where a name is there twice', () => {
  const twice = webOf(graphOf([], ['a/README > Plan', 'b/README > Plan']))
  const at = new Map(
    twice.things.map(({ id }, i) => [id, { id, x: i, y: 0, r: 5 }])
  )
  const { dots } = pictureOf(twice, at, null, null, thing => thing.name)
  expect(dots.map(dot => dot.label)).toEqual([
    ['README', 'a'],
    ['Plan'],
    ['README', 'b'],
  ])
  expect(dots[0]?.title).toBe('README, a')
})

it('names the one with the most links first, or what is searched only', () => {
  expect(draw().names.ids[0]).toBe('note:Hub.md')
  const found = draw('alone')
  expect(found.names).toMatchObject({ ids: ['note:Alone.md'], always: 1 })
  const rest = found.dots.map(dot => dot.rest)
  expect(rest.filter(light => light === 1)).toHaveLength(1)
})
