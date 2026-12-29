/**
 * Replies that are typed and not saved yet, kept at once in the web view's
 * own storage: EnvForIO can be quit from the tray before a save comes about.
 * They are saved when the submission is opened the next time. Saving each key
 * would need no such copy, but would make each one a step of Undo.
 *
 * A copy goes away once it is saved, when the reply is as it was again, and
 * with its point. It only ever takes the place of a text it was typed over
 * (`over`): anything else is newer, or another point with the same id (an
 * Undo, a restored backup).
 */
const PREFIX = 'unsaved-reply-'

interface Unsaved {
  submission: number
  point: number
  reply: string
  over: string[] // what may be saved now: the text before, and those sent since
}

function read(point: string): Unsaved | null {
  try {
    const text = localStorage.getItem(PREFIX + point) ?? 'null'
    return JSON.parse(text) as Unsaved | null
  } catch {
    return null
  }
}

function write(kept: Unsaved): void {
  try {
    localStorage.setItem(PREFIX + kept.point, JSON.stringify(kept))
  } catch {
    // Storage is full or off: it is still saved when the typing rests.
  }
}

/** `before`: the reply as the page has it, saved or on its way. */
export function keepUnsaved(
  submission: number,
  point: number,
  reply: string,
  before: string
): void {
  const over = new Set(read(String(point))?.over).add(before)
  if (reply === before && over.size === 1) dropUnsaved(point)
  else write({ submission, point, reply, over: [...over] })
}

/** `saved` is in the database; more may have been typed since. */
export function savedReply(point: number, saved: string): void {
  const kept = read(String(point))
  if (kept?.reply === saved) dropUnsaved(point)
  else if (kept) write({ ...kept, over: [saved] })
}

export const dropUnsaved = (point: number): void =>
  localStorage.removeItem(PREFIX + point)

export const unsavedOf = (submission: number): Unsaved[] =>
  Object.keys(localStorage)
    .filter(key => key.startsWith(PREFIX))
    .flatMap(key => read(key.slice(PREFIX.length)) ?? [])
    // One of an earlier form says nothing of what it was typed over.
    .filter(kept => kept.submission === submission && Array.isArray(kept.over))
