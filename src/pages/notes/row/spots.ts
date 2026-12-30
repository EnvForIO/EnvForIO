/**
 * Where each thing of the row stands: some whole, beside each other, and the
 * others as strips with their title at the edges. Only the arithmetic, in px.
 */
import type { NoteRow, RowItem } from '@/store/note-row'

/** px at the text size in use. */
export interface Sizes {
  gap: number
  strip: number // a title at the edge
  note: number // the least a note gets
  card: number // a run, a paper or an idea beside a note
  one: number // a narrower row shows one, and no strips
  two: number // a narrower row has two strips at a side, else three
  pad: number // beside the text, both sides
}

export const SIZES: Sizes = {
  gap: 8,
  strip: 36,
  note: 384,
  card: 352,
  one: 704,
  two: 1000,
  pad: 48,
}

export interface Spot {
  x: number
  /** null: a strip, or behind one. */
  width: number | null
  isHidden: boolean
  /** The outer strip of a side stands for this many more. */
  more: number
}

interface Shown {
  from: number
  to: number
}

const isCard = (item: RowItem | undefined) => item?.kind !== 'note'

export const isNarrow = (room: number, sizes: Sizes) => room < sizes.one

const mostStrips = (room: number, sizes: Sizes) => (room < sizes.two ? 2 : 3)

const stripsOf = (count: number, room: number, sizes: Sizes) =>
  isNarrow(room, sizes) ? 0 : Math.min(count, mostStrips(room, sizes))

function fits(
  items: RowItem[],
  { from, to }: Shown,
  room: number,
  sizes: Sizes
): boolean {
  if (from < 0 || from > to || to >= items.length) return false
  if (from === to) return true
  if (isNarrow(room, sizes)) return false
  const strips =
    stripsOf(from, room, sizes) + stripsOf(items.length - 1 - to, room, sizes)
  const whole = items.slice(from, to + 1)
  const least = whole.reduce(
    (sum, item) => sum + (isCard(item) ? sizes.card : sizes.note),
    0
  )
  const gaps = (whole.length + strips - 1) * sizes.gap
  return least + strips * sizes.strip + gaps <= room
}

/** Which are whole: those that were, if the one in use is among them, and as
 *  many more as fit. */
export function shownIn(row: NoteRow, room: number, sizes: Sizes): Shown {
  const { items, at } = row
  const grow = (shown: Shown, by: 'left' | 'right'): Shown => {
    const next =
      by === 'left'
        ? { ...shown, from: shown.from - 1 }
        : { ...shown, to: shown.to + 1 }
    return fits(items, next, room, sizes) ? grow(next, by) : shown
  }
  if (at >= row.from && at <= row.to && fits(items, row, room, sizes))
    return grow(
      // Just opened or closed: first those it came from.
      row.from === row.to
        ? grow({ from: at, to: at }, 'left')
        : grow({ from: row.from, to: row.to }, 'right'),
      row.from === row.to ? 'right' : 'left'
    )
  // One before them brings those after it along, one after them those before.
  const only = { from: at, to: at }
  return at < row.from
    ? grow(grow(only, 'right'), 'left')
    : grow(grow(only, 'left'), 'right')
}

export interface Places extends Shown {
  spots: Spot[]
  /** The longest line of text, so that lines stay as they are while strips
   *  come and go; null: as long as a note's own. */
  lines: number | null
}

export function placesOf(row: NoteRow, room: number, sizes: Sizes): Places {
  const { items } = row
  const { gap, strip, card } = sizes
  const { from, to } = shownIn(row, room, sizes)
  const last = items.length - 1
  const left = stripsOf(from, room, sizes)
  const right = stripsOf(last - to, room, sizes)
  const whole = items.slice(from, to + 1)
  const cards = whole.filter(isCard).length
  const notes = whole.length - cards
  const gaps = (whole.length - 1) * gap
  const free = room - (left + right) * (strip + gap) - gaps

  const widthOf = (item: RowItem) => {
    if (notes === 0) return Math.floor(free / whole.length)
    return isCard(item) ? card : Math.floor((free - cards * card) / notes)
  }
  const before = (i: number): Spot => {
    const nth = i - (from - left) // of the strips
    return {
      x: left === 0 ? -strip - gap : Math.max(0, nth) * (strip + gap),
      width: null,
      isHidden: nth < 0 || left === 0,
      more: nth === 0 ? i : 0,
    }
  }
  const after = (i: number): Spot => {
    const nth = i - to - 1
    const toEdge = right - Math.min(right - 1, nth) // strips, with this one
    return {
      x: room + gap - (right === 0 ? 0 : toEdge * (strip + gap)),
      width: null,
      isHidden: nth >= right,
      more: nth === right - 1 ? last - i : 0,
    }
  }
  const ahead = whole.map(widthOf)
  const startOf = (nth: number) =>
    ahead
      .slice(0, nth)
      .reduce((x, width) => x + width + gap, left * (strip + gap))
  const spots = items.map((_, i) => {
    if (i < from) return before(i)
    if (i > to) return after(i)
    const width = ahead[i - from] ?? 0
    return { x: startOf(i - from), width, isHidden: false, more: 0 }
  })

  const steady =
    room - mostStrips(room, sizes) * (strip + gap) - gaps - cards * card
  const lines =
    notes === 0 || whole.length < 2
      ? null
      : Math.floor(steady / notes) - sizes.pad
  return { from, to, spots, lines }
}
