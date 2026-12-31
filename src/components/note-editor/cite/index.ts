/**
 * Citing papers in a note, `[@rivera2025silence, p. 4]`:
 * - `syntax.ts`      Pandoc's notation, also for the Markdown parser
 * - `state.ts`       what the text cites; `library.ts` asks for the papers
 * - `draw.ts`, `preview.ts`  how it looks; `names.ts` after APA
 * - `suggest.ts`     the list after `@`; `change.ts` what goes into the text
 * - `references.ts`  the list below the text
 * - `open.ts`, `CitePreview.tsx`, `ChoosePaper.tsx`  the paper itself
 * - `keep.ts`        makes the keys last
 *
 * The numbers of equations are in `math/numbers.ts`.
 */
import { type Extension, Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { isPiece } from '../math/numbers'
import { leaveBrackets } from './change'
import { keepKeys } from './keep'
import { openCited } from './open'
import { citePreview } from './preview'
import { references } from './references'
import { citeSuggestions } from './suggest'
import './cite.css'

/** For the editor. The references only where it is a page of its own. */
export const citing = (hasReferences: boolean): Extension => [
  citeSuggestions,
  Prec.high(keymap.of([{ key: 'Enter', run: leaveBrackets }])),
  citePreview,
  openCited,
  keepKeys,
  hasReferences ? references : [],
]

/** For a piece of a note, only to read. */
export const citesToRead: Extension = [isPiece.of(true), citePreview]
