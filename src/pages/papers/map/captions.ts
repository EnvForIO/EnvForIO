/**
 * The labels of a map over time. `labels.ts` says where they go; here they
 * fade in and out, slide when their place changes a little, and swap places
 * unseen when it changes a lot.
 */
import type { MapContent, OwnedPaper } from '@/lib/tauri-bindings'
import type { Caption } from './draw'
import { labelBelow, placeLabels, type TextSize } from './labels'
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

const FADE = 0.09 // s
const SLIDE = 0.07 // s
const NEARBY = 22 // px, a change of place that may be seen

/** Larger and darker for what matters more. */
const STYLES = {
  centre: { size: 14, weight: 650, strength: 1 },
  first: { size: 12, weight: 500, strength: 0.95 },
  other: { size: 11, weight: 400, strength: 0.72 },
}

export function setCaptions(
  captions: Captions,
  content: MapContent,
  owned: OwnedPaper[],
  widthOf: (text: string, size: number, weight: number) => number
): void {
  const { ids, always } = labelOrder(content, owned)
  const papers = new Map(
    [content.centre, ...content.near.map(n => n.paper)].map(p => [p.workId, p])
  )
  const all = new Map<string, Moving>()
  ids.forEach((id, i) => {
    const paper = papers.get(id)
    if (!paper) return
    const style = STYLES[i === 0 ? 'centre' : i < always ? 'first' : 'other']
    const text = labelOf(paper)
    const old = captions.all.get(id)
    all.set(id, {
      id,
      text,
      ...style,
      room: {
        width: widthOf(text, style.size, 600), // as wide as when it is lit
        height: style.size * 1.25,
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

/** Finds places for the labels at zoom `k`, for papers where they will rest. */
export function placeCaptions(
  { all, order, always }: Captions,
  scene: Scene,
  k: number
): void {
  const circles = order.flatMap(id => {
    const body = scene.bodies.get(id)
    if (!body) return []
    const { x, y } = scene.calmIn > 0 ? body.home : body
    const marks = (body.ownership === 'none' ? 0 : 5) + (body.isCentre ? 6 : 0)
    return { id, x: x * k, y: y * k, r: body.goal.r * Math.sqrt(k) + marks }
  })
  if (circles.length === 0) return
  const none = { width: 0, height: 0 }
  const roomOf = (id: string) => all.get(id)?.room ?? none
  const labels = new Map(
    placeLabels(circles, roomOf, always).map(l => [l.id, l])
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
