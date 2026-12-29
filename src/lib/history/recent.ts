/** The things opened last: papers, ideas, notes, projects, submissions
 *  and tasks. */
import { PASSING } from './trail'

export type Thing =
  | { kind: 'paper' | 'note'; id: string }
  | { kind: 'idea' | 'project' | 'task' | 'submission'; id: number }

export interface Opened {
  thing: Thing
  since: number // ms
}

const MOST = 20 // some may be deleted by the time they are shown

export const isSame = (a: Thing, b: Thing) => a.kind === b.kind && a.id === b.id

/** Puts `thing` first, without what was only passed on the way to it. */
export function opened(recent: Opened[], thing: Thing, now: number): Opened[] {
  const [last] = recent
  const wasPassed = last !== undefined && now - last.since < PASSING
  const before = wasPassed ? recent.slice(1) : recent
  const others = before.filter(one => !isSame(one.thing, thing))
  return [{ thing, since: now }, ...others].slice(0, MOST)
}
