/**
 * The moving parts of a map: every paper is a weight on a spring that holds
 * it at its place, and lines pass on a part of any pull. No drawing and no
 * browser here, so it can be tested.
 *
 * - A new map grows out of its centre, the closest papers first.
 * - From one map to another, papers of both travel; the others fade out and
 *   in a little nearer to the centre, so going back looks like the reverse.
 * - A dragged paper stays where it is put; its neighbours give way.
 */
import type { LibraryMap } from '@/lib/tauri-bindings'
import { layoutMap, type Placed } from './layout'
import { linesOf, type Line } from './lines'
import { yearsOf } from './model'
import { toneOf } from './shade'

export interface Body extends Placed {
  vx: number
  vy: number
  home: { x: number; y: number }
  wait: number // s until it starts to move
  shown: number // 0..1, how much of it is there: size and opacity
  light: number // 0..1, less while others are pointed at
  rest: number // its light while nothing is pointed at
  isLeaving: boolean
  isHeld: boolean // under the pointer
  isPinned: boolean // was put here
  tone: number | null // of its colour: 0 is the oldest paper, 1 the newest
  // Size and colour differ from map to map, so they travel as well.
  goal: { r: number; tone: number | null }
  hasNotes: boolean
  isCentre: boolean
}

/** A line that fades with its papers and lights up with one of them. */
export interface Thread extends Line {
  shown: number
  lit: number
  isLeaving: boolean
}

interface Mood {
  pull: number // of the spring to its place, 1/s²
  damping: number // 1/s
  fade: number // s
  isLoose: boolean // lines pull too, papers push each other
}

// Damped below critical everywhere: things arrive with a little give.
const GROW: Mood = { pull: 130, damping: 17.5, fade: 0.11, isLoose: false }
const GROW_FAST: Mood = { pull: 260, damping: 25.5, fade: 0.07, isLoose: false }
const TRAVEL: Mood = { pull: 80, damping: 15.5, fade: 0.13, isLoose: false }
const REST: Mood = { pull: 42, damping: 7.6, fade: 0.1, isLoose: true }

const LINE_PULL = 95
const PUSH = 420 // between circles that touch
const GAP = 7
const STEP = 1 / 125 // s, short enough for the stiffest spring
const DIM = 0.45 // the others fade, but stay to be found again
const LIGHT = 0.075 // s, soft enough not to flicker, short enough to follow
const SHAPE = 0.14 // s, for size and colour
const STAGGER = 0.24 // s between the first paper to start and the last

export interface Scene {
  bodies: Map<string, Body>
  lines: Thread[]
  mood: Mood
  calmIn: number // s until lines pull again after an opening
  lit: string | null
  near: Set<string> | null // the lit paper and those tied to it, if any
}

export const emptyScene = (): Scene => ({
  bodies: new Map(),
  lines: [],
  mood: REST,
  calmIn: 0,
  lit: null,
  near: null,
})

// ---------------------------------------------------------------------------
// Changing what is on it

/** Shows a map: grown from nothing, or out of the one shown before. */
export function showMap(scene: Scene, map: LibraryMap, isFast: boolean): void {
  const isFirst = scene.bodies.size === 0
  const { papers } = map
  const places = layoutMap(map)
  const ids = new Set(papers.map(p => p.id))
  const years = yearsOf(papers)
  const tied = new Set(map.links.flatMap(link => [link.a, link.b]))

  for (const body of scene.bodies.values()) {
    if (ids.has(body.id)) continue
    body.isLeaving = true
    body.isHeld = body.isPinned = false
    body.home = { x: body.x * 0.8, y: body.y * 0.8 }
  }
  papers.forEach((paper, i) => {
    const place = places[i]
    if (!place) return
    const { x, y, r } = place
    const tone = toneOf(paper.year, years)
    // Without a line, beside a map that has some: there, but quiet.
    const isLoose = tied.size > 0 && !tied.has(paper.id) && !paper.hasNotes
    const rest = isLoose && map.centre === null ? DIM : 1
    const old = scene.bodies.get(paper.id)
    scene.bodies.set(paper.id, {
      id: paper.id,
      x: old?.x ?? (isFirst ? 0 : x * 0.8),
      y: old?.y ?? (isFirst ? 0 : y * 0.8),
      vx: old?.vx ?? 0,
      vy: old?.vy ?? 0,
      r: old?.r ?? r,
      home: { x, y },
      wait: isFirst
        ? (i / papers.length) * STAGGER * (isFast ? 0.4 : 1)
        : old
          ? 0
          : 0.12,
      shown: old?.shown ?? 0,
      light: old?.light ?? rest,
      rest,
      isLeaving: false,
      isHeld: false,
      isPinned: false,
      tone: old?.tone ?? tone,
      goal: { r, tone },
      hasNotes: paper.hasNotes,
      isCentre: paper.id === map.centre,
    })
  })
  const before = new Map(scene.lines.map(l => [`${l.a} ${l.b}`, l]))
  const lines = linesOf(map.links).map(line => {
    const key = `${line.a} ${line.b}`
    const shown = before.get(key)?.shown ?? 0
    before.delete(key)
    return { ...line, shown, lit: 0, isLeaving: false }
  })
  const leaving = [...before.values()].map(l => ({ ...l, isLeaving: true }))
  scene.lines = [...leaving, ...lines]
  scene.mood = isFirst ? (isFast ? GROW_FAST : GROW) : TRAVEL
  scene.calmIn = 0.9
  light(scene, null)
}

const lightOf = ({ lit, near }: Scene, { id, rest }: Body): number =>
  id === lit ? 1 : near && !near.has(id) ? Math.min(DIM, rest) : rest

export function light(scene: Scene, id: string | null): void {
  scene.lit = id !== null && scene.bodies.has(id) ? id : null
  scene.near = null
  if (scene.lit === null) return
  scene.near = new Set([scene.lit])
  for (const { a, b, isLeaving } of scene.lines) {
    if (isLeaving) continue
    if (a === scene.lit) scene.near.add(b)
    if (b === scene.lit) scene.near.add(a)
  }
  // Tied to nothing: its ring says where it is, the rest need not fade.
  if (scene.near.size === 1) scene.near = null
}

export function hold(scene: Scene, id: string, x: number, y: number): void {
  const body = scene.bodies.get(id)
  if (!body) return
  scene.mood = REST
  scene.calmIn = 0
  body.isHeld = body.isPinned = true
  body.x = x
  body.y = y
  body.vx = body.vy = 0
}

export function letGo(scene: Scene): void {
  for (const body of scene.bodies.values()) body.isHeld = false
}

/** Everything back to where the map put it. */
export function unpin(scene: Scene): void {
  for (const body of scene.bodies.values()) body.isPinned = false
}

// ---------------------------------------------------------------------------
// Moving

/** The share of the way that is gone after `dt`, whatever the frame rate. */
export const after = (dt: number, time: number): number =>
  1 - Math.exp(-dt / time)

/** Moves everything on by `dt` seconds. False once all is at rest. */
export function step(scene: Scene, dt: number): boolean {
  const times = Math.max(1, Math.ceil(dt / STEP))
  for (let i = 0; i < times; i++) move(scene, dt / times)
  if (scene.calmIn > 0) {
    scene.calmIn -= dt
    if (scene.calmIn <= 0) scene.mood = REST
  }

  let isMoving = scene.calmIn > 0
  for (const body of scene.bodies.values()) {
    if (body.wait > 0) {
      isMoving = true
      continue
    }
    const shown = body.isLeaving ? 0 : 1
    const light = lightOf(scene, body)
    body.shown += (shown - body.shown) * after(dt, scene.mood.fade)
    body.light += (light - body.light) * after(dt, LIGHT)
    const { r, tone } = body.goal
    body.r += (r - body.r) * after(dt, SHAPE)
    if (tone === null || body.tone === null) body.tone = tone
    else body.tone += (tone - body.tone) * after(dt, SHAPE)
    if (body.isLeaving && body.shown < 0.02) {
      scene.bodies.delete(body.id)
      continue
    }
    const isFading =
      Math.abs(shown - body.shown) > 0.004 ||
      Math.abs(light - body.light) > 0.004 ||
      Math.abs(r - body.r) > 0.05 ||
      Math.abs((tone ?? 0) - (body.tone ?? 0)) > 0.004
    if (!isFading) {
      body.shown = shown
      body.light = light
      body.r = r
      body.tone = tone
    }
    if (isFading || Math.hypot(body.vx, body.vy) > 1.5) isMoving = true
  }
  for (const line of scene.lines) {
    const shown = line.isLeaving ? 0 : 1
    const lit = scene.lit === line.a || scene.lit === line.b ? 1 : 0
    line.shown += (shown - line.shown) * after(dt, scene.mood.fade * 1.4)
    line.lit += (lit - line.lit) * after(dt, LIGHT)
    if (Math.abs(shown - line.shown) + Math.abs(lit - line.lit) > 0.008)
      isMoving = true
    else {
      line.shown = shown
      line.lit = lit
    }
  }
  scene.lines = scene.lines.filter(l => !l.isLeaving || l.shown > 0.02)
  return isMoving
}

function move(scene: Scene, dt: number): void {
  const { pull, damping, isLoose } = scene.mood
  const bodies = [...scene.bodies.values()]
  const force = new Map(bodies.map(b => [b, { x: 0, y: 0 }]))
  for (const b of bodies) {
    const f = force.get(b)
    if (!f) continue
    f.x = pull * (b.home.x - b.x) - damping * b.vx
    f.y = pull * (b.home.y - b.y) - damping * b.vy
  }
  if (isLoose) {
    // A line passes on how far its other end is from home, so with every
    // paper in its place nothing pulls.
    for (const { a, b, strength, isLeaving } of scene.lines) {
      if (isLeaving) continue
      const [p, q] = [scene.bodies.get(a), scene.bodies.get(b)]
      if (!p || !q) continue
      const by = LINE_PULL * (0.25 + 0.75 * strength)
      const x = by * (q.x - q.home.x - (p.x - p.home.x))
      const y = by * (q.y - q.home.y - (p.y - p.home.y))
      add(force.get(p), x, y)
      add(force.get(q), -x, -y)
    }
    // By place and not with slices: a folder can have 600 papers.
    for (let i = 0; i < bodies.length; i++) {
      const p = bodies[i] as Body
      for (let j = i + 1; j < bodies.length; j++) {
        const q = bodies[j] as Body
        const x = q.x - p.x
        const y = q.y - p.y
        const reach = p.r + q.r + GAP
        if (x > reach || -x > reach || y > reach || -y > reach) continue
        const distance = Math.hypot(x, y) || 1
        const into = reach - distance
        if (into <= 0) continue
        const by = (PUSH * into) / distance
        add(force.get(p), -by * x, -by * y)
        add(force.get(q), by * x, by * y)
      }
    }
  }
  for (const b of bodies) {
    if (b.wait > 0) {
      b.wait -= dt
      continue
    }
    const f = force.get(b)
    if (!f || b.isPinned) continue
    b.vx += f.x * dt
    b.vy += f.y * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
  }
}

function add(
  force: { x: number; y: number } | undefined,
  x: number,
  y: number
) {
  if (!force) return
  force.x += x
  force.y += y
}

/** For those who asked for less motion: the end of every movement, at once. */
export function finish(scene: Scene): void {
  for (const body of scene.bodies.values()) {
    body.wait = 0
    body.shown = body.isLeaving ? 0 : 1
    body.light = lightOf(scene, body)
    body.r = body.goal.r
    body.tone = body.goal.tone
    if (body.isLeaving) scene.bodies.delete(body.id)
  }
  scene.lines = scene.lines.filter(l => !l.isLeaving)
  for (const line of scene.lines) {
    line.shown = 1
    line.lit = scene.lit === line.a || scene.lit === line.b ? 1 : 0
  }
  scene.mood = REST
  scene.calmIn = 0
  for (let i = 0; i < 400; i++) move(scene, STEP)
}

/** The paper at a point of the map; small ones are still easy to hit. */
export function paperAt(
  scene: Scene,
  x: number,
  y: number,
  k: number
): Body | null {
  let best: Body | null = null
  let nearest = Infinity
  for (const body of scene.bodies.values()) {
    if (body.isLeaving) continue
    const reach = Math.max(body.r * Math.sqrt(k) + 5, 14) / k
    const distance = Math.hypot(body.x - x, body.y - y)
    if (distance > reach || distance - body.r >= nearest) continue
    nearest = distance - body.r
    best = body
  }
  return best
}
