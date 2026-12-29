/** The colour of each role, as its dot in the list and in the filter. None is
 *  that of a state: amber is for what is due. */
import type { Role } from './tally'

export const ROLE_COLOR: Record<Role, string> = {
  First: 'var(--primary)',
  Second: 'var(--data-terracotta)',
  Corresponding: 'var(--data-violet)',
  Last: 'var(--data-leaf)',
  Middle: 'var(--data-slate)',
}
