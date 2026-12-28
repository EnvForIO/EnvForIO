/**
 * The labels of a map over time. `labels.ts` says where they go; here they
 * fade in and out, slide when their place changes a little, and swap places
 * unseen when it changes a lot.
 */
import type { LibraryMap } from '@/lib/tauri-bindings'
import type { Caption } from './draw'
import { labelBelow, placeLabels, type TextSize } from './labels'
import { controlsIn, type Size, type View } from './viewport'
import { labelOf, labelOrder } from './model'
import { after, type Scene } from './scene'

interface Moving extends Caption {
  room: TextSize
  to: { x: number; y: number } | null // null: no room, not written
}

export interface Captions {
  all: Map<string, Moving>
  order: string[]
  always: number
}

export const noCaptions = (): Captions => ({
  all: new Map(),
  order: [],
  always: 0,
})

const SIZE = 12 // px
const LINE = 15 // px
const FADE = 0.09 // s
const SLIDE = 0.07 // s
const NEARBY = 22 // px, a change of place that may be seen

export function setCaptions(
  captions: Captions,
  map: LibraryMap,
  widthOf: (text: string, size: number, weight: number) => number
): void {
  const { ids, always } = labelOrder(map)
  const papers = new Map(map.papers.map(p => [p.id, p]))
  const all = new Map<string, Moving>()
  ids.forEach(id => {
    const paper = papers.get(id)
    if (!paper) return
    const lines = labelOf(paper)
    const old = captions.all.get(id)
    all.set(id, {
      id,
      lines,
      line: LINE,
      size: SIZE,
      weight: id === map.centre ? 600 : 400,
      strength: 1,
      room: {
        // As wide as when it is lit.
        width: Math.max(0, ...lines.map(l => widthOf(l, SIZE, 600))),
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
}

/** Finds places for the labels in a view, for papers where they will rest. */
export function placeCaptions(
  { all, order, always }: Captions,
  scene: Scene,
  view: View,
  size: Size | null
): void {
  const { k } = view
  // Those without a label are not written over either.
  const rest = [...scene.bodies.keys()].filter(id => !all.has(id))
  const circles = [...order, ...rest].flatMap(id => {
    const body = scene.bodies.get(id)
    if (!body) return []
    const { x, y } = scene.calmIn > 0 ? body.home : body
    const marks = (body.hasNotes ? 5 : 0) + (body.isCentre ? 11 : 0)
    return { id, x: x * k, y: y * k, r: body.goal.r * Math.sqrt(k) + marks }
  })
  if (circles.length === 0) return
  const none = { width: 0, height: 0, line: 0 }
  const roomOf = (id: string) => all.get(id)?.room ?? none
  const at = new Map(circles.map(c => [c.id, c]))
  const lines = scene.lines.flatMap(line => {
    const [a, b] = [at.get(line.a), at.get(line.b)]
    return a && b && !line.isLeaving ? { a, b } : []
  })
  const labels = new Map(
    placeLabels(
      circles,
      roomOf,
      always,
      lines,
      size ? [controlsIn(view, size)] : []
    ).map(l => [l.id, l])
  )
  for (const circle of circles) {
    const caption = all.get(circle.id)
    if (!caption) continue
    const label = labels.get(circle.id)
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
    // The lit paper has its name in any case.
    const goal = caption.id === lit || (to && away <= NEARBY) ? 1 : 0
    caption.shown += (goal - caption.shown) * after(dt, FADE)
    if (Math.abs(goal - caption.shown) > 0.004 || away > NEARBY) isMoving = true
    else caption.shown = goal
  }
  return isMoving
}
