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

export const LINE = 14 // px, the height of a label
const GAP = 3
const ASCENT = 11 // from the top of the line to the baseline

const boxOf = (x: number, top: number, width: number): Box => ({
  left: x - width / 2,
  right: x + width / 2,
  top,
  bottom: top + LINE,
})

const boxesMeet = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

function boxMeetsCircle(box: Box, c: Circle) {
  const x = Math.min(Math.max(c.x, box.left), box.right)
  const y = Math.min(Math.max(c.y, box.top), box.bottom)
  return Math.hypot(c.x - x, c.y - y) < c.r + 1
}

/** Below, above, beside and at the corners of the circle, best first. */
function places(c: Circle, width: number, gap = GAP): Box[] {
  const below = c.y + c.r + gap
  const above = c.y - c.r - gap - LINE
  const side = c.r + gap + 2 + width / 2
  const corner = c.r * 0.7 + gap + width / 2
  const low = c.y + c.r * 0.7 + gap - 2
  const high = c.y - c.r * 0.7 - gap - LINE + 2
  return [
    boxOf(c.x, below, width),
    boxOf(c.x, above, width),
    boxOf(c.x + side, c.y - LINE / 2, width),
    boxOf(c.x - side, c.y - LINE / 2, width),
    boxOf(c.x + corner, low, width),
    boxOf(c.x - corner, low, width),
    boxOf(c.x + corner, high, width),
    boxOf(c.x - corner, high, width),
  ]
}

const written = (id: string, box: Box): Label => ({
  id,
  x: (box.left + box.right) / 2,
  y: box.top + ASCENT,
})

/** The place under a circle, for the one label that must show. */
export const labelBelow = (c: Circle): Label =>
  written(c.id, boxOf(c.x, c.y + c.r + GAP, 0))

/**
 * `circles` in order of importance: the first ones choose first, and the
 * first `always` get a label in any case.
 */
export function placeLabels(
  circles: Circle[],
  widthOf: (id: string) => number,
  always = 0
): Label[] {
  // Beyond this, a map that is all in view has its edge.
  const left = Math.min(...circles.map(c => c.x - c.r)) - SIDE
  const right = Math.max(...circles.map(c => c.x + c.r)) + SIDE
  const taken: Box[] = []
  const labels: Label[] = []
  for (const [i, circle] of circles.entries()) {
    const width = widthOf(circle.id)
    const open = (box: Box) =>
      box.left >= left &&
      box.right <= right &&
      !taken.some(other => boxesMeet(box, other))
    const hidden = (box: Box) =>
      circles.filter(c => c.id !== circle.id && boxMeetsCircle(box, c)).length
    let place = places(circle, width).find(box => open(box) && !hidden(box))
    if (!place && i < always) {
      // Further off, and rather over a circle than not at all.
      const all = [GAP, GAP + LINE / 2, GAP + LINE, GAP + 2 * LINE]
        .flatMap(gap => places(circle, width, gap))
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
