/**
 * Which papers of a map belong together: each joins the group its closest
 * papers are in, until nobody moves (label propagation,
 * https://doi.org/10.1103/PhysRevE.76.036106). The layout keeps groups
 * together, so they can be seen at first sight.
 */
import type { MapContent } from '@/lib/tauri-bindings'

const ROUNDS = 20 // it nearly always rests after four

/** A group for each paper but the centre, which belongs to all of them. */
export function groupsOf({
  centre,
  near,
  links,
}: MapContent): Map<string, string> {
  const ids = near.map(n => n.paper.workId)
  const group = new Map(ids.map(id => [id, id]))
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false
    for (const id of ids) {
      const pull = new Map<string, number>()
      for (const { a, b, weight } of links) {
        if (a === centre.workId || b === centre.workId) continue
        const other = a === id ? b : b === id ? a : null
        const theirs = other === null ? undefined : group.get(other)
        if (theirs) pull.set(theirs, (pull.get(theirs) ?? 0) + weight)
      }
      const own = group.get(id) ?? id
      let best = own
      // The own group wins a tie, so this comes to rest.
      for (const [name, force] of pull)
        if (force > (pull.get(best) ?? 0) + 1e-9) best = name
      if (best === own) continue
      group.set(id, best)
      moved = true
    }
    if (!moved) break
  }
  return group
}
