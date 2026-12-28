import { expect, it } from 'vitest'
import type { MapContent } from '@/lib/tauri-bindings'
import {
  emptyScene,
  finish,
  hold,
  letGo,
  light,
  paperAt,
  showMap,
  step,
} from './scene'
import { paper } from './test-map'

const map = (centre: string, around: string[]): MapContent => ({
  centre: paper(centre),
  near: around.map((id, i) => ({
    paper: paper(id),
    closeness: 1 - i / around.length,
  })),
  links: around.map((id, i) => ({
    a: centre,
    b: id,
    weight: 0.9 - i * 0.1,
  })),
  earlier: [],
  later: [],
})
const first = map('A', ['B', 'C', 'D', 'E'])

function open(content = first) {
  const scene = emptyScene()
  showMap(scene, content, [], false)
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
  showMap(scene, map('B', ['A', 'X']), [], false)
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
  expect(body(scene, 'C').light).toBeLessThan(0.2)
  light(scene, null)
  rest(scene)
  expect(body(scene, 'C').light).toBe(1)
})

it('finds the paper under the pointer', () => {
  const scene = open()
  finish(scene)
  const { x, y } = body(scene, 'C')
  expect(paperAt(scene, x + 3, y, 1)?.id).toBe('C')
  expect(paperAt(scene, 5000, 0, 1)).toBeNull()
})
