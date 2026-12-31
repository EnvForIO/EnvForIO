/**
 * Footnotes in a note: `[^1]`, `[^name]`, their texts `[^1]: ...`, and
 * `^[said on the spot]`.
 *
 * - `syntax.ts`  what the parser has to know
 * - `find.ts`    all of a note's footnotes; `place.ts` where a new text goes
 * - `marks.ts`   how they look; `draw.ts` the same without an editor
 * - `point.ts`   card, clicks and keys; `go.ts` the way there and back
 * - `suggest.ts` what `[^` offers; `write.ts` the field for its words,
 *   `words.ts` what it says there and in the note; `undo.ts` taking it back
 * - `unused.ts`  offers to delete the text when its last mark is gone
 */
import type { Extension } from '@codemirror/state'
import { footnoteWays } from './go'
import { footnoteMarks } from './marks'
import { footnoteKeys, footnotePointer } from './point'
import { undoneFootnotes } from './undo'
import { unusedFootnotes } from './unused'
import { footnoteWriter } from './write'
import './footnotes.css'

/** Where a note is only read: a card, and the way to a text that is there. */
export const footnotesToRead: Extension = [
  footnoteMarks,
  footnoteWays,
  footnotePointer,
]

export const footnotes: Extension = [
  footnotesToRead,
  footnoteKeys,
  footnoteWriter,
  undoneFootnotes,
  unusedFootnotes,
]
