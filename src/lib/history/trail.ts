/**
 * The places visited, as in a browser: which one is shown, those before it
 * and those after it. Only the rules; what a place is, is in `places.ts`.
 *
 * Notable rules:
 * - a place is known by its name, "page:thing": another selection in the
 *   same place changes that step and adds none
 * - what was only passed on the way (with the arrow keys down a list, say)
 *   is no step
 * - what was deleted since is left out when its turn comes
 */
export interface Step<P> {
  place: P
  since: number // ms
}

export interface Trail<P> {
  steps: Step<P>[]
  at: number // the one shown
}

const MOST = 100 // steps
export const PASSING = 500 // ms
const LISTS = ['ideas', 'papers', 'notes', 'calendar'] // pages one walks through

const pageOf = (name: string) => name.split(':', 1)[0] ?? name

/** Whether `last` was not a stop of its own before `next`. */
function isPassed(last: string, next: string, stayed: number): boolean {
  if (pageOf(last) !== pageOf(next)) return false
  // A list with nothing open yet, or no longer: its thing was deleted.
  if (last === pageOf(last) || next === pageOf(next)) return true
  return stayed < PASSING && LISTS.includes(pageOf(next))
}

/** `place` is shown now, for whatever reason. */
export function visit<P>(
  trail: Trail<P>,
  place: P,
  nameOf: (place: P) => string,
  now: number
): Trail<P> {
  const here = trail.steps[trail.at]
  if (!here) return { steps: [{ place, since: now }], at: 0 }
  const last = nameOf(here.place)
  const next = nameOf(place)
  if (last === next)
    return {
      ...trail,
      steps: trail.steps.map(step =>
        step === here ? { ...here, place } : step
      ),
    }
  const isStop = !isPassed(last, next, now - here.since)
  const before = trail.steps.slice(0, trail.at + (isStop ? 1 : 0))
  // There and back while passing: the step before is this very place.
  const previous = before.at(-1)
  if (previous && nameOf(previous.place) === next) before.pop()
  const steps = [...before, { place, since: now }].slice(-MOST)
  return { steps, at: steps.length - 1 }
}

/**
 * One step back (-1) or forward (1), to the next place that is still there.
 * Stays where it is when there is none that way.
 */
export async function move<P>(
  trail: Trail<P>,
  by: -1 | 1,
  nameOf: (place: P) => string,
  isThere: (place: P) => Promise<boolean>
): Promise<Trail<P>> {
  const steps = [...trail.steps]
  let at = trail.at
  const here = steps[at]
  for (;;) {
    const next = steps[at + by]
    if (!here || !next) return { steps, at }
    const isOther = nameOf(next.place) !== nameOf(here.place)
    if (isOther && (await isThere(next.place))) return { steps, at: at + by }
    steps.splice(at + by, 1)
    if (by < 0) at -= 1
  }
}
