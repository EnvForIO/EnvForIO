/** The colour a new project starts with. */
import { USER_COLORS } from '@/lib/user-colors'

export const COLORS = USER_COLORS.map(({ color }) => color)

/** The first colour the fewest open projects have, so none looks like
 *  another while there are colours left. */
export function nextColor(
  projects: { color: string; isArchived: boolean }[]
): string {
  const uses = (color: string) =>
    projects.filter(p => !p.isArchived && p.color === color).length
  return COLORS.reduce((best, color) =>
    uses(color) < uses(best) ? color : best
  )
}
