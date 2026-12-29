/**
 * Which papers stand on the small card.
 *
 * Notable rules:
 * - by itself: those that need the user before the others, up to the five;
 *   they then stand by their next date, or the days would look out of order.
 *   Only papers that count
 * - chosen ones stay in the user's order; one sent on to another venue is
 *   followed there. What is gone is left out, but stays chosen: Undo may
 *   bring it back
 * - with none of the chosen left the card picks by itself again
 */
import type { Submission } from '@/lib/tauri-bindings'
import { byNextDate } from '@/pages/submissions/list/tally'
import { isYourTurn } from '@/pages/submissions/words'

export const MOST = 5 // papers on the card

const automatic = (
  all: Submission[],
  today: string,
  now: number
): Submission[] => {
  const papers = byNextDate(
    all.filter(s => s.counts),
    now
  )
  const shown = [
    ...papers.filter(s => isYourTurn(s, today)),
    ...papers.filter(s => !isYourTurn(s, today)),
  ].slice(0, MOST)
  return papers.filter(s => shown.includes(s))
}

/** The paper where it is now. */
function followed(all: Submission[], id: number): Submission | undefined {
  let s = all.find(one => one.id === id)
  // As many steps as there are papers: never round in a circle.
  for (let i = 0; s?.next && i < all.length; i++) {
    const { id: next } = s.next
    s = all.find(one => one.id === next)
  }
  return s?.counts ? s : undefined
}

export function onCard(
  all: Submission[],
  picked: number[] | null,
  today: string,
  now: number
): { papers: Submission[]; isAutomatic: boolean } {
  const chosen = (picked ?? []).flatMap(id => followed(all, id) ?? [])
  const papers = [...new Set(chosen)]
  return papers.length > 0
    ? { papers, isAutomatic: false }
    : { papers: automatic(all, today, now), isAutomatic: true }
}

/** One place up (-1) or down (1). */
export function moved(ids: number[], id: number, by: 1 | -1): number[] {
  const at = ids.indexOf(id)
  const other = ids[at + by]
  if (at < 0 || other === undefined) return ids
  return ids.map(one => (one === id ? other : one === other ? id : one))
}
