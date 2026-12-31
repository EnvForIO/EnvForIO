/**
 * The properties at the top of a note, YAML between `---` lines, shown as rows
 * of a name and a value. The text of the note is all there is: the rows read
 * it anew after each change and write only the lines of the one changed.
 *
 * - `top.ts`    where they are; `syntax.ts` the same for the Markdown parser
 * - `scalar.ts` one value; `read.ts` all of them; `write.ts` changes of text
 * - `state.ts`  rows or text; `guard.ts` keeps typing in the note out of them
 * - `meanwhile.ts` another program changed what somebody writes in;
 *   `merge.ts` both changes in one value; `press.ts` nothing moves in a click
 * - `letters.ts` only what differs; `steps.ts` Undo after another program
 * - `change.ts` what the rows and the menu do; `keys.ts` in and out by key
 * - `PropertyRows.tsx` the rows, with `Row`, `TextValue`, `ListValue`,
 *   `Offers` (what is offered while typing) and `NewRow`
 */
import type { Extension } from '@codemirror/state'
import { guard } from './guard'
import { propertyKeys } from './keys'
import { propertyState } from './state'
import { rowSteps } from './steps'
import './properties.css'

export const properties: Extension = [
  propertyState,
  rowSteps,
  guard,
  propertyKeys,
]
