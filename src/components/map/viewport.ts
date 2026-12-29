/**
 * Which part of a map is in view: a point of the map at (x, y) is drawn at
 * (x * k + view.x, y * k + view.y). Views change by gliding, see `glide`.
 */
import type { Placed } from './picture'

export interface View {
  k: number
  x: number
  y: number
}

/** The canvas, and how much of it is covered by the list at the right. */
export interface Size {
  width: number
  height: number
  covered: number
  bottom: number // px at the bottom that something lies over
}

export const SMALLEST = 0.2 // a large map may ask for less: `least`
const LARGEST = 4
const FIT_LARGEST = 1.35 // a map of three papers does not fill the page
// px kept free around the circles, for labels
export const SIDE = 64
export const ENDS = 40 // above and below

const clamp = (k: number, least: number) =>
  Math.min(LARGEST, Math.max(least, k))

/** Everything in view. */
export function fit(
  placed: Placed[],
  { width, height, covered, bottom: under }: Size,
  least = SMALLEST
): View {
  const left = Math.min(...placed.map(p => p.x - p.r))
  const right = Math.max(...placed.map(p => p.x + p.r))
  const top = Math.min(...placed.map(p => p.y - p.r))
  const bottom = Math.max(...placed.map(p => p.y + p.r))
  const free = width - covered
  const freeHeight = height - under - 2 * ENDS
  const k = Math.min(
    clamp(
      Math.min(
        (free - 2 * (SIDE + 8)) / (right - left),
        freeHeight / (bottom - top)
      ),
      least
    ),
    FIT_LARGEST
  )
  return {
    k,
    x: free / 2 - ((left + right) / 2) * k,
    y: ENDS + freeHeight / 2 - ((top + bottom) / 2) * k,
  }
}

/** Where the buttons of `MapControls` lie, as px from the map's origin. */
export function controlsIn(view: View, { width, height, covered }: Size) {
  const right = width - covered - view.x
  const bottom = height - view.y
  return { left: right - 40, right, top: bottom - 100, bottom }
}

/** Larger or smaller, with the point (x, y) of the screen staying put. */
export function zoomAt(
  view: View,
  factor: number,
  x: number,
  y: number,
  least = SMALLEST
): View {
  const k = clamp(view.k * factor, least)
  const change = k / view.k
  return { k, x: x - (x - view.x) * change, y: y - (y - view.y) * change }
}

type Wheel = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey'>

/**
 * A wheel zooms, two fingers on a touchpad move the map, and a pinch (which
 * browsers send as Ctrl and the wheel) zooms. Browsers do not say which
 * device it is: a mouse wheel turns in whole steps of 100 or more, straight.
 */
export function wheel(
  view: View,
  e: Wheel,
  x: number,
  y: number,
  least = SMALLEST
): View {
  const isMouse =
    e.deltaMode !== 0 ||
    (e.deltaX === 0 && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY))
  if (isMouse) return zoomAt(view, e.deltaY < 0 ? 1.25 : 1 / 1.25, x, y, least)
  if (e.ctrlKey) return zoomAt(view, Math.exp(-e.deltaY / 100), x, y, least)
  return { ...view, x: view.x - e.deltaX, y: view.y - e.deltaY }
}

/**
 * `share` of the way from one view to another. The place moves with the
 * scale, not beside it: the point zoomed at stays under the pointer the
 * whole way.
 */
export function glide(from: View, to: View, share: number): View {
  const k = from.k * (to.k / from.k) ** share
  const change = to.k - from.k
  const way = Math.abs(change) < 1e-6 ? share : (k - from.k) / change
  return {
    k,
    x: from.x + (to.x - from.x) * way,
    y: from.y + (to.y - from.y) * way,
  }
}

export const isSameView = (a: View, b: View): boolean =>
  Math.abs(a.k / b.k - 1) < 0.0005 &&
  Math.abs(a.x - b.x) < 0.1 &&
  Math.abs(a.y - b.y) < 0.1
