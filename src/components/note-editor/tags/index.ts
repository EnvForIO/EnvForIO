/**
 * `#tags` in the text. `syntax.ts` what is one, `draw.ts` how it looks and
 * what a click does, `suggest.ts` the tags in use behind a `#`.
 */
import type { Extension } from '@codemirror/state'
import { tagLook } from './draw'
import { tagKeys } from './suggest'
import './tags.css'

export const tags: Extension = [tagLook, tagKeys]
