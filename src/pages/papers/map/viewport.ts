/**
 * Which part of a map is in view: a point of the map at (x, y) is drawn at
 * (x * k + view.x, y * k + view.y).
 */
import type { Placed } from './layout'

export interface View {
  k: number
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

const SMALLEST = 0.35
const LARGEST = 4
const FIT_LARGEST = 1.35 // a map of three papers does not fill the page
export const SIDE = 64 // px kept free around the circles, for labels
const TOP = 36
const BOTTOM = 72 // and for the legend

const clamp = (k: number) => Math.min(LARGEST, Math.max(SMALLEST, k))

/** All papers in view. */
export function fit(placed: Placed[], { width, height }: Size): View {
  const left = Math.min(...placed.map(p => p.x - p.r))
  const right = Math.max(...placed.map(p => p.x + p.r))
  const top = Math.min(...placed.map(p => p.y - p.r))
  const bottom = Math.max(...placed.map(p => p.y + p.r))
  const freeHeight = height - TOP - BOTTOM
  const k = Math.min(
    clamp(
      Math.min((width - 2 * SIDE) / (right - left), freeHeight / (bottom - top))
    ),
    FIT_LARGEST
  )
  return {
    k,
    x: width / 2 - ((left + right) / 2) * k,
    y: TOP + freeHeight / 2 - ((top + bottom) / 2) * k,
  }
}

/** Larger or smaller, with the point (x, y) of the screen staying put. */
export function zoomAt(view: View, factor: number, x: number, y: number): View {
  const k = clamp(view.k * factor)
  const change = k / view.k
  return { k, x: x - (x - view.x) * change, y: y - (y - view.y) * change }
}

type Wheel = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey'>

/**
 * A wheel zooms, two fingers on a touchpad move the map, and a pinch (which
 * browsers send as Ctrl and the wheel) zooms. Browsers do not say which
 * device it is: a mouse wheel turns in whole steps of 100 or more, straight.
 */
export function wheel(view: View, e: Wheel, x: number, y: number): View {
  const isMouse =
    e.deltaMode !== 0 ||
    (e.deltaX === 0 && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY))
  if (isMouse) return zoomAt(view, e.deltaY < 0 ? 1.2 : 1 / 1.2, x, y)
  if (e.ctrlKey) return zoomAt(view, Math.exp(-e.deltaY / 100), x, y)
  return { ...view, x: view.x - e.deltaX, y: view.y - e.deltaY }
}
