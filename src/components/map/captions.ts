/**
 * The labels of a map over time. `labels.ts` says where they go; here they
 * fade in and out, slide when their place changes a little, and swap places
 * unseen when it changes a lot.
 */
import type { Caption } from './draw'
import { labelBelow, placeLabels, type Box, type TextSize } from './labels'
import type { Picture } from './picture'
import { controlsIn, type Size, type View } from './viewport'
import { after, type Scene } from './scene'

interface Moving extends Caption {
  room: TextSize
  to: { x: number; y: number } | null // null: no room, not written
}

export interface Captions {
  all: Map<string, Moving>
  order: string[]
  always: number
  from: number // px, the radius on screen that the others need
  area: Box | null // where labels have places, from the map's origin in px
}

export const noCaptions = (): Captions => ({
  all: new Map(),
  order: [],
  always: 0,
  from: 0,
  area: null,
})

const SIZE = 12 // px
const LINE = 15 // px
const FADE = 0.09 // s
const SLIDE = 0.07 // s
const NEARBY = 22 // px, a change of place that may be seen

export function setCaptions(
  captions: Captions,
  { centre, dots, names: { ids, always, from } }: Picture,
  widthOf: (text: string, size: number, weight: number) => number
): void {
  const byId = new Map(dots.map(dot => [dot.id, dot]))
  const all = new Map<string, Moving>()
  ids.forEach(id => {
    const dot = byId.get(id)
    if (!dot) return
    const lines = dot.label
    const old = captions.all.get(id)
    const isSame = old?.lines.join('\n') === lines.join('\n')
    all.set(id, {
      id,
      lines,
      line: LINE,
      size: SIZE,
      weight: id === centre ? 600 : 400,
      strength: 1,
      room: {
        // As wide as when it is lit.
        width: isSame
          ? old.room.width
          : Math.max(0, ...lines.map(l => widthOf(l, SIZE, 600))),
        height: lines.length * LINE,
        line: LINE,
      },
      shown: old?.shown ?? 0,
      x: old?.x ?? 0,
      y: old?.y ?? 0,
      to: null,
    })
  })
  captions.all = all
  captions.order = ids
  captions.always = always
  captions.from = from
}

const MANY = 700 // dots, from where on only those near what is in sight count

/** The part of a map to find places in, on screen: three times as wide and as
 *  high as what is in sight. Null for all of a smaller map. */
function areaOf(scene: Scene, view: View, size: Size | null): Box | null {
  if (!size || scene.bodies.size <= MANY) return null
  const { width, height } = size
  const [left, top] = [-view.x - width, -view.y - height]
  return { left, right: left + 3 * width, top, bottom: top + 3 * height }
}

/** Whether the view went so far that other dots need their labels. */
export const isOutside = ({ area }: Captions, view: View, size: Size | null) =>
  area !== null &&
  size !== null &&
  (-view.x < area.left ||
    -view.y < area.top ||
    size.width - view.x > area.right ||
    size.height - view.y > area.bottom)

/** Finds places for the labels in a view, for dots where they will rest. */
export function placeCaptions(
  captions: Captions,
  scene: Scene,
  view: View,
  size: Size | null
): void {
  const { all, order, always, from } = captions
  const { k } = view
  const area = areaOf(scene, view, size)
  captions.area = area
  const isIn = ({ x, y }: { x: number; y: number }) =>
    area === null ||
    (x > area.left && x < area.right && y > area.top && y < area.bottom)
  const isNamed = (id: string, i: number) =>
    i < always || (scene.bodies.get(id)?.goal.r ?? 0) * Math.sqrt(k) >= from
  const named = new Set(order.filter(isNamed))
  // Those without a label are not written over either.
  const rest = [...scene.bodies.keys()].filter(id => !named.has(id))
  const every = [...named, ...rest].flatMap(id => {
    const body = scene.bodies.get(id)
    if (!body) return []
    const { x, y } = scene.calmIn > 0 ? body.home : body
    const marks = (body.hasRing ? 5 : 0) + (body.isCentre ? 11 : 0)
    return { id, x: x * k, y: y * k, r: body.goal.r * Math.sqrt(k) + marks }
  })
  const circles = every.filter(isIn)
  if (circles.length === 0) return
  const roomOf = (id: string) => (named.has(id) && all.get(id)?.room) || null
  const at = new Map(every.map(c => [c.id, c]))
  const lines = scene.lines.flatMap(line => {
    const [a, b] = [at.get(line.a), at.get(line.b)]
    if (!a || !b || line.isLeaving) return []
    return isIn(a) || isIn(b) ? { a, b } : []
  })
  const labels = new Map(
    placeLabels(
      circles,
      roomOf,
      every.slice(0, always).filter(isIn).length,
      lines,
      size ? [controlsIn(view, size)] : []
    ).map(l => [l.id, l])
  )
  for (const circle of circles) {
    const caption = all.get(circle.id)
    if (!caption) continue
    const label = named.has(circle.id) ? labels.get(circle.id) : undefined
    caption.to = label ? { x: label.x - circle.x, y: label.y - circle.y } : null
    if (caption.shown > 0.02) continue
    const start = label ?? labelBelow(circle, caption.room)
    caption.x = start.x - circle.x
    caption.y = start.y - circle.y
  }
}

/** Moves the labels on by `dt` seconds. False once they rest. */
export function stepCaptions(
  { all }: Captions,
  lit: string | null,
  dt: number
): boolean {
  let isMoving = false
  for (const caption of all.values()) {
    const { to } = caption
    const dx = to ? to.x - caption.x : 0
    const dy = to ? to.y - caption.y : 0
    const away = Math.hypot(dx, dy)
    if (away > NEARBY && caption.shown < 0.06) {
      caption.x += dx
      caption.y += dy
    } else if (away <= NEARBY && away > 0.05) {
      caption.x += dx * after(dt, SLIDE)
      caption.y += dy * after(dt, SLIDE)
      isMoving = true
    }
    // The lit dot has its name in any case.
    const goal = caption.id === lit || (to && away <= NEARBY) ? 1 : 0
    caption.shown += (goal - caption.shown) * after(dt, FADE)
    // The lit one stays where it is until it may swap places unseen.
    const isSwapping = away > NEARBY && caption.id !== lit
    if (Math.abs(goal - caption.shown) > 0.004 || isSwapping) isMoving = true
    else caption.shown = goal
  }
  return isMoving
}
