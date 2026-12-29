import { expect, it } from 'vitest'
import type { LibraryMap } from '@/lib/tauri-bindings'
import { pictureOf } from '@/pages/papers/map/picture'
import { mapOf, paper } from '@/pages/papers/map/test-map'
import {
  dotAt,
  emptyScene,
  finish,
  hold,
  letGo,
  light,
  showPicture,
  step,
} from './scene'

const map = (centre: string, around: string[]): LibraryMap =>
  mapOf(
    [centre, ...around].map((id, i) =>
      paper(id, { closeness: 1 - i / (around.length + 1) })
    ),
    around.map((id, i) => ({
      a: centre,
      b: id,
      weight: 0.9 - i * 0.1,
      cites: true,
    }))
  )
const first = map('A', ['B', 'C', 'D', 'E'])

function open(content = first) {
  const scene = emptyScene()
  showPicture(scene, pictureOf(content), false)
  return scene
}
/** Seconds until it rests, at 60 frames a second. */
function rest(scene: ReturnType<typeof open>) {
  for (let i = 1; i < 600; i++) if (!step(scene, 1 / 60)) return i / 60
  throw new Error('it never rests')
}
const body = (scene: ReturnType<typeof open>, id: string) => {
  const found = scene.bodies.get(id)
  if (!found) throw new Error(`no ${id}`)
  return found
}
const far = (scene: ReturnType<typeof open>, id: string) => {
  const { x, y, home } = body(scene, id)
  return Math.hypot(x - home.x, y - home.y)
}

it('grows out of the centre, near papers first, and then rests', () => {
  const scene = open()
  expect(body(scene, 'B')).toMatchObject({ x: 0, y: 0, shown: 0 })
  for (let i = 0; i < 8; i++) step(scene, 1 / 60)
  expect(body(scene, 'B').shown).toBeGreaterThan(body(scene, 'E').shown)
  for (let i = 0; i < 40; i++) step(scene, 1 / 60) // 0.8 s in all
  for (const id of ['B', 'E']) expect(far(scene, id)).toBeLessThan(3)
  expect(rest(scene)).toBeLessThan(1)
})

it('gives way to a dragged paper and comes to rest', () => {
  const scene = open()
  finish(scene)
  const { home } = body(scene, 'A')
  hold(scene, 'A', home.x + 120, home.y)
  for (let i = 0; i < 90; i++) step(scene, 1 / 60)
  expect(far(scene, 'B')).toBeGreaterThan(15) // follows
  expect(far(scene, 'B')).toBeLessThan(115) // but not all the way
  letGo(scene)
  expect(rest(scene)).toBeLessThan(3)
  expect(body(scene, 'A').x).toBe(home.x + 120) // stays where it was put
})

it('keeps the papers of both maps moving, and fades the others', () => {
  const scene = open()
  finish(scene)
  const before = { ...body(scene, 'B') }
  showPicture(scene, pictureOf(map('B', ['A', 'X'])), false)
  expect(body(scene, 'B')).toMatchObject({ x: before.x, y: before.y, shown: 1 })
  expect(body(scene, 'C').isLeaving).toBe(true)
  expect(body(scene, 'X').shown).toBe(0)
  rest(scene)
  expect([...scene.bodies.keys()].sort()).toEqual(['A', 'B', 'X'])
  expect(far(scene, 'B')).toBeLessThan(1)
})

it('dims what is not tied to the paper pointed at', () => {
  const scene = open()
  finish(scene)
  light(scene, 'B')
  rest(scene)
  expect([body(scene, 'A').light, body(scene, 'B').light]).toEqual([1, 1])
  expect(body(scene, 'C').light).toBeCloseTo(0.45) // still to be found
  light(scene, null)
  rest(scene)
  expect(body(scene, 'C').light).toBe(1)
})

it('leaves the others as they are for a paper tied to nothing', () => {
  const scene = open(mapOf([paper('A'), paper('B')], [], false))
  finish(scene)
  light(scene, 'A')
  rest(scene)
  expect(body(scene, 'B').light).toBe(1)
})

it('finds the paper under the pointer', () => {
  const scene = open()
  finish(scene)
  const { x, y } = body(scene, 'C')
  expect(dotAt(scene, x + 3, y, 1)?.id).toBe('C')
  expect(dotAt(scene, 5000, 0, 1)).toBeNull()
})

it('keeps papers without a line quiet beside those with one', () => {
  const papers = [
    paper('A'),
    paper('B'),
    paper('C'),
    paper('D', { hasNotes: true }),
  ]
  const link = { a: 'A', b: 'B', weight: 0.5, cites: false }
  const lightOf = (links: LibraryMap['links']) => {
    const scene = open(mapOf(papers, links, false))
    finish(scene)
    return papers.map(p => body(scene, p.id).light)
  }
  expect(lightOf([link])).toEqual([1, 1, 0.45, 1])
  expect(lightOf([])).toEqual([1, 1, 1, 1])
})
