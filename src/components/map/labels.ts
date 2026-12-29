/**
 * Which labels of a map are written and where: never over a circle or
 * another label, and beside the lines if there is a place. The dots
 * that matter most get theirs further off if need be, or over a few small
 * circles. What finds no place is left out until the
 * map is zoomed in or the dot is pointed at.
 */
import { gridOf } from './grid'
import { ENDS, SIDE } from './viewport'

export interface Circle {
  id: string
  x: number
  y: number
  r: number
}

/** A line between two dots. */
export interface Stroke {
  a: Circle
  b: Circle
}

export interface Label {
  id: string
  x: number // the middle of the text
  y: number // the baseline of its first line
}

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** The room a label takes, in px. */
export interface TextSize {
  width: number
  height: number // of all its lines
  line: number // of one
}

const GAP = 4
const MOST_HIDDEN = 3 * 8 ** 2 // of circles' r², under a label that matters
const AIR = 3 // px between two labels, at least
const ASCENT = 0.78 // of a line, from its top to the baseline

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

/** The part of the line inside the box, cut off side by side, is not empty. */
function lineMeetsBox({ a, b }: Stroke, box: Box) {
  if (Math.max(a.x, b.x) < box.left || Math.min(a.x, b.x) > box.right)
    return false
  if (Math.max(a.y, b.y) < box.top || Math.min(a.y, b.y) > box.bottom)
    return false
  let [from, to] = [0, 1]
  for (const [start, way, least, most] of [
    [a.x, b.x - a.x, box.left, box.right],
    [a.y, b.y - a.y, box.top, box.bottom],
  ] as const) {
    if (way === 0) {
      if (start < least || start > most) return false
      continue
    }
    const ends = [(least - start) / way, (most - start) / way]
    from = Math.max(from, Math.min(...ends))
    to = Math.min(to, Math.max(...ends))
  }
  return from < to
}

const around = ({ x, y, r }: Circle): Box => ({
  left: x - r,
  right: x + r,
  top: y - r,
  bottom: y + r,
})

/** Below, above, beside and at the corners of the circle, best first. */
function places(c: Circle, size: TextSize): Box[] {
  const { width, height } = size
  const gap = GAP
  const below = c.y + c.r + gap
  const above = c.y - c.r - gap - height
  const side = c.r + gap + 6 + width / 2 // clear of the ring when selected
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

const AROUND = 16 // directions
const FURTHEST = 3 // half lines of text away from the circle

/** All around the circle, each round half a line of text further off. */
function placesFurtherOff(c: Circle, size: TextSize): Box[] {
  const { width, height, line } = size
  return Array.from({ length: FURTHEST * AROUND }, (_, i) => {
    const angle = ((i % AROUND) / AROUND) * 2 * Math.PI
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
    const own = (Math.abs(dx) * width + Math.abs(dy) * height) / 2
    const far = c.r + GAP + (Math.floor(i / AROUND) * line) / 2 + own
    return boxOf(c.x + dx * far, c.y + dy * far - height / 2, size)
  })
}

const written = (id: string, box: Box, { line }: TextSize): Label => ({
  id,
  x: (box.left + box.right) / 2,
  y: box.top + line * ASCENT,
})

/** The place under a circle, for the one label that must show. */
export const labelBelow = (c: Circle, size: TextSize): Label =>
  written(c.id, boxOf(c.x, c.y + c.r + GAP, size), size)

/**
 * `circles` in order of importance: the first ones choose first, and the
 * first `always` also get a label where the others would not.
 */
export function placeLabels(
  circles: Circle[],
  sizeOf: (id: string) => TextSize | null, // null: only not written over
  always = 0,
  lines: Stroke[] = [],
  kept: Box[] = [] // what no label may lie under
): Label[] {
  // Beyond this, a map that is all in view has its edge.
  const left = Math.min(...circles.map(c => c.x - c.r)) - SIDE
  const right = Math.max(...circles.map(c => c.x + c.r)) + SIDE
  const top = Math.min(...circles.map(c => c.y - c.r)) - ENDS
  const bottom = Math.max(...circles.map(c => c.y + c.r)) + ENDS
  const matters = new Set(circles.slice(0, always).map(c => c.id))
  const taken = gridOf<Box>()
  for (const box of kept) taken.add(box, box)
  // Only what is near enough to matter: a map can have thousands of dots.
  const dots = gridOf<Circle>()
  for (const c of circles) dots.add(c, around(c))
  const strokes = gridOf<Stroke>()
  for (const line of lines) strokes.addLine(line, line)
  const labels: Label[] = []
  for (const [i, circle] of circles.entries()) {
    const size = sizeOf(circle.id)
    if (!size) continue
    const open = (box: Box) =>
      box.left >= left &&
      box.right <= right &&
      box.top >= top &&
      box.bottom <= bottom &&
      !taken.some(box, 2 * AIR, other => boxesMeet(box, other))
    const isOver = (box: Box) => (c: Circle) =>
      c.id !== circle.id && boxMeetsCircle(box, c)
    let place: Box | undefined
    for (const box of places(circle, size)) {
      if (!open(box) || dots.some(box, 2, isOver(box))) continue
      const isCrossed = strokes.some(box, 0, line => lineMeetsBox(line, box))
      if (!isCrossed || !place) place = box
      if (!isCrossed) break
    }
    if (!place && i < always) {
      // Further off, and rather over small circles than not at all.
      const all = [
        ...places(circle, size),
        ...placesFurtherOff(circle, size),
      ].filter(open)
      const hidden = (box: Box) =>
        dots
          .near(box, 2)
          .filter(isOver(box))
          .reduce(
            (sum, c) => sum + (matters.has(c.id) ? Infinity : c.r ** 2),
            0
          )
      const least = Math.min(...all.map(hidden))
      if (least <= MOST_HIDDEN) place = all.find(box => hidden(box) === least)
    }
    if (!place) continue
    taken.add(place, place)
    labels.push(written(circle.id, place, size))
  }
  return labels
}
