/**
 * The row of things open side by side on the Notes page: notes, and the runs,
 * papers and ideas they link to. Each was opened from the one before it. Only
 * the rules; `ui-store.ts` keeps the row and `pages/notes/row/` draws it.
 *
 * Notable rules:
 * - nothing is in the row twice: asked for again, the row goes to it
 * - what is opened from one takes the place of all that was after that one
 * - `from` to `to` were whole when last something was done here; how many fit
 *   depends on the window (`row/spots.ts`)
 */
import { movedPath, noteName } from '@/lib/note-path'

export type RowThing =
  { kind: 'note'; id: string } | { kind: 'paper' | 'idea' | 'run'; id: number }

export type RowItem = RowThing & {
  /** The link in the one before it that led here, as it is written there. */
  via?: string | undefined
}

export interface NoteRow {
  items: RowItem[]
  /** The one in use. */
  at: number
  from: number
  to: number
  /** The last one took a place, instead of coming beside another. */
  isSwapped: boolean
}

export const NO_ROW: NoteRow = {
  items: [],
  at: 0,
  from: 0,
  to: 0,
  isSwapped: true,
}

export const nameOfThing = ({ kind, id }: RowThing): string => `${kind}:${id}`

export const indexIn = ({ items }: NoteRow, thing: RowThing): number =>
  items.findIndex(item => nameOfThing(item) === nameOfThing(thing))

/** The last one in use, with as many before it as fit. */
const endingWith = (items: RowItem[], isSwapped: boolean): NoteRow => {
  const at = items.length - 1
  return { items, at, from: at, to: at, isSwapped }
}

/** A row of its own. */
export const rowOf = (thing: RowThing): NoteRow => endingWith([thing], true)

export function openedFrom(
  row: NoteRow,
  from: RowThing,
  thing: RowThing,
  how: { via?: string | undefined; inPlace?: boolean | undefined } = {}
): NoteRow {
  const there = indexIn(row, thing)
  if (there >= 0) return goneTo(row, there)
  const at = indexIn(row, from)
  if (at < 0) return rowOf(thing) // closed meanwhile
  if (how.inPlace) return endingWith([...row.items.slice(0, at), thing], true)
  const item = how.via === undefined ? thing : { ...thing, via: how.via }
  return endingWith([...row.items.slice(0, at + 1), item], false)
}

export const goneTo = (row: NoteRow, at: number): NoteRow =>
  at === row.at || at < 0 || at >= row.items.length ? row : { ...row, at }

/** Without some: what was opened from them stays. */
export function without(
  row: NoteRow,
  isOut: (item: RowItem) => boolean
): NoteRow {
  const items = row.items.filter(item => !isOut(item))
  if (items.length === row.items.length) return row
  if (items.length === 0) return NO_ROW
  const before = row.items.slice(0, row.at).filter(item => !isOut(item)).length
  const at = Math.min(before, items.length - 1)
  // Nothing is said of who is whole: as many as fit, first those before.
  return { items, at, from: at, to: at, isSwapped: false }
}

/** After what was at the path `from` went to `to`. */
export function movedRow(row: NoteRow, from: string, to: string): NoteRow {
  const items = row.items.map(item => {
    if (item.kind !== 'note') return item
    const id = movedPath(item.id, from, to)
    if (id === item.id) return item
    // Rust writes the new name into the link.
    const via = item.via?.replace(noteName(item.id), () => noteName(id))
    return { ...item, id, via }
  })
  return items.some((item, i) => item !== row.items[i])
    ? { ...row, items }
    : row
}

export const notesIn = ({ items }: NoteRow): string[] =>
  items.flatMap(item => (item.kind === 'note' ? [item.id] : []))

/** The note in use; beside a card, the one it was opened from. */
export function noteOf(row: NoteRow): string | null {
  const before = notesIn({ ...row, items: row.items.slice(0, row.at + 1) })
  return before.at(-1) ?? notesIn(row)[0] ?? null
}
