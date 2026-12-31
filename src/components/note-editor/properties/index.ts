/**
 * The properties at the top of a note, YAML between `---` lines, shown as rows
 * of a name and a value. The text of the note is all there is: the rows read
 * it anew after each change and write only the lines of the one changed.
 *
 * - `top.ts`    where they are; `syntax.ts` the same for the Markdown parser
 * - `scalar.ts` one value; `read.ts` all of them; `write.ts` changes of text
 * - `state.ts`  rows or text; `guard.ts` keeps typing in the note out of them
 * - `change.ts` what the rows and the menu do; `keys.ts` in and out by key
 * - `PropertyRows.tsx` the rows, with `Row`, `TextValue`, `ListValue`,
 *   `Offers` (what is offered while typing) and `NewRow`
 */
import type { Extension } from '@codemirror/state'
import { topGuard } from './guard'
import { propertyKeys } from './keys'
import { propertyState } from './state'
import './properties.css'

export const properties: Extension = [propertyState, topGuard, propertyKeys]
