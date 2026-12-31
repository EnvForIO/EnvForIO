/** Where the properties of a note are: see `lib/note-properties.ts`. */
import type { Text } from '@codemirror/state'
import { linesOf, topIn, type TopRange } from '@/lib/note-properties'

export type { TopRange }

const known = new WeakMap<Text, TopRange | null>()

export function topOf(doc: Text): TopRange | null {
  const before = known.get(doc)
  if (before !== undefined) return before
  const top = topIn(doc.iterLines())
  known.set(doc, top)
  return top
}

const SOME = 4096 // characters

/** The same for what a parser reads from. */
export function topOfInput(input: {
  length: number
  read: (from: number, to: number) => string
}): TopRange | null {
  // Most notes have none, and one look says so.
  if (!/^\uFEFF?---/.test(input.read(0, Math.min(4, input.length)))) return null
  for (let size = SOME; ; size *= 8) {
    const isWhole = size >= input.length
    const text = input.read(0, Math.min(size, input.length))
    const top = topIn(linesOf(text))
    // Cut off, its last line may be another one.
    if (isWhole || (top && top.to < text.length)) return top
    if (!top && !mayGoOn(text)) return null
  }
}

/** Whether what is there reads as properties that have not ended yet. */
const mayGoOn = (text: string) =>
  topIn(linesOf(`${text.slice(0, text.lastIndexOf('\n') + 1)}a:\n---`)) !== null
