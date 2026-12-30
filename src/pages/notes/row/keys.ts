/**
 * What tells one block of the row from another for React. A note keeps its
 * key when it is renamed or moved, or its editor would start afresh and lose
 * what Ctrl+Z can take back.
 */
import { movedPath } from '@/lib/note-path'
import { nameOfThing, type RowThing } from '@/store/note-row'

const keys = new Map<string, string>() // by path
let last = 0

export function keyOf(thing: RowThing): string {
  if (thing.kind !== 'note') return nameOfThing(thing)
  const known = keys.get(thing.id)
  if (known !== undefined) return known
  const key = `note-${++last}`
  keys.set(thing.id, key)
  return key
}

/** Another folder: a note there may have the same path as one here. */
export const forgetKeys = (): void => keys.clear()

export function moveKeys(from: string, to: string): void {
  for (const [path, key] of [...keys]) {
    const now = movedPath(path, from, to)
    if (now === path) continue
    keys.delete(path)
    keys.set(now, key)
  }
}
