/**
 * The day of a to-do, `- [ ] rerun seed 3 2027-01-02`: with one it comes into
 * My Day. Only where the host knows which day is today (`today`): in the notes
 * of the folder, and not in its templates.
 *
 * - `read.ts`   what a line says; `own.ts` which days in words were typed here
 * - `write.ts`  writing a day out, and when; `marks.ts` how it looks
 * - `DayMenu.tsx` another day; `menu-host.ts` between it and its button
 */
import type { Extension } from '@codemirror/state'
import { looseDays, todoMarks } from './marks'
import { ownDays } from './own'
import { leaving } from './write'
import './todos.css'

export { dayBegan } from './own'
export { writeTypedDays } from './write'

export const todos: Extension = [ownDays, todoMarks, looseDays, leaving]
