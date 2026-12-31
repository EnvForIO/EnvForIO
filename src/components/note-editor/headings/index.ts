/** Headings: `find.ts` has them and which one a link means, `go.ts` goes
 *  there, `suggest.ts` offers them after `[[Name#`, and `renamed.ts` tells
 *  the page when the words of one were changed. */
import type { Extension } from '@codemirror/state'
import { headingChanges } from './renamed'
import { headingHint, onToHeadings } from './suggest'

export const headings: Extension = [headingChanges, onToHeadings, headingHint]
