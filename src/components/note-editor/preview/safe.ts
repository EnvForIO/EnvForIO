/**
 * The last word on what is drawn over a text. CodeMirror takes a decoration
 * that hides a line break only from a state field (`blocks.ts`); from a plugin
 * it is an error that ends the whole editor. A parser can always be wrong
 * about where a line ends, so one that would is left out here: then its source
 * shows, and nothing worse.
 */
import type { Range, Text } from '@codemirror/state'
import { Decoration, type DecorationSet } from '@codemirror/view'

export const drawnInLines = (
  doc: Text,
  found: readonly Range<Decoration>[]
): DecorationSet =>
  Decoration.set(
    found.filter(
      ({ from, to, value }) =>
        !value.point || from === to || to <= doc.lineAt(from).to
    ),
    true
  )
