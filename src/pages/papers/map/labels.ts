/**
 * Which labels of a map are written and where: never over a circle or
 * another label. The papers that matter most always get theirs, further off if
 * need be. Of the others, one that finds no place is left out until the map
 * is zoomed in or the paper is pointed at.
 */
import { SIDE } from './viewport'

export interface Circle {
  id: string
  x: number
  y: number
  r: number
}

export interface Label {
  id: string
  x: number // the middle of the text
  y: number // its baseline
}

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** The room a label takes, in px. */
export interface TextSize {
  width: number
  height: number
}

const GAP = 4
const AIR = 3 // px between two labels, at least
const ASCENT = 0.78 // of the height, from the top to the baseline

const boxOf = (x: number, top: number, { width, height }: TextSize): Box => ({
  left: x - width / 2,
  right: x + width / 2,
  top,
  bottom: top + height,
})

const boxesMeet = (a: Box, b: Box) =>
  a.left < b.right + 2 * AIR &&
  b.left < a.right + 2 * AIR &&
  a.top < b.bottom + AIR &&
  b.top < a.bottom + AIR

function boxMeetsCircle(box: Box, c: Circle) {
  const x = Math.min(Math.max(c.x, box.left), box.right)
  const y = Math.min(Math.max(c.y, box.top), box.bottom)
  return Math.hypot(c.x - x, c.y - y) < c.r + 2
}

/** Below, above, beside and at the corners of the circle, best first. */
function places(c: Circle, size: TextSize, gap = GAP): Box[] {
  const { width, height } = size
  const below = c.y + c.r + gap
  const above = c.y - c.r - gap - height
  const side = c.r + gap + 2 + width / 2
  const corner = c.r * 0.7 + gap + width / 2
  const low = c.y + c.r * 0.7 + gap - 2
  const high = c.y - c.r * 0.7 - gap - height + 2
  return [
    boxOf(c.x, below, size),
    boxOf(c.x, above, size),
    boxOf(c.x + side, c.y - height / 2, size),
    boxOf(c.x - side, c.y - height / 2, size),
    boxOf(c.x + corner, low, size),
    boxOf(c.x - corner, low, size),
    boxOf(c.x + corner, high, size),
    boxOf(c.x - corner, high, size),
  ]
}

const written = (id: string, box: Box): Label => ({
  id,
  x: (box.left + box.right) / 2,
  y: box.top + (box.bottom - box.top) * ASCENT,
})

/** The place under a circle, for the one label that must show. */
export const labelBelow = (c: Circle, size: TextSize): Label =>
  written(c.id, boxOf(c.x, c.y + c.r + GAP, size))

/**
 * `circles` in order of importance: the first ones choose first, and the
 * first `always` get a label in any case.
 */
export function placeLabels(
  circles: Circle[],
  sizeOf: (id: string) => TextSize,
  always = 0
): Label[] {
  // Beyond this, a map that is all in view has its edge.
  const left = Math.min(...circles.map(c => c.x - c.r)) - SIDE
  const right = Math.max(...circles.map(c => c.x + c.r)) + SIDE
  const taken: Box[] = []
  const labels: Label[] = []
  for (const [i, circle] of circles.entries()) {
    const size = sizeOf(circle.id)
    const open = (box: Box) =>
      box.left >= left &&
      box.right <= right &&
      !taken.some(other => boxesMeet(box, other))
    const hidden = (box: Box) =>
      circles.filter(c => c.id !== circle.id && boxMeetsCircle(box, c)).length
    let place = places(circle, size).find(box => open(box) && !hidden(box))
    if (!place && i < always) {
      // Further off, and rather over a circle than not at all.
      const all = [0, 0.5, 1, 2]
        .flatMap(n => places(circle, size, GAP + n * size.height))
        .filter(open)
      const least = Math.min(...all.map(hidden))
      place = all.find(box => hidden(box) === least)
    }
    if (!place) continue
    taken.push(place)
    labels.push(written(circle.id, place))
  }
  return labels
}
