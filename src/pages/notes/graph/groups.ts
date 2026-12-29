/**
 * Which notes of a large graph belong together: more links among them than
 * chance would give (modularity, by the Louvain method,
 * doi:10.1088/1742-5468/2008/10/P10008). The same links give the same groups.
 */
type Weights = Map<number, number>[] // to each neighbour, itself included

const MOST_ROUNDS = 20

/** One step: each goes to the neighbouring group it is tied to most. */
function gather(ties: Weights): number[] {
  const degree = ties.map(to => [...to.values()].reduce((a, b) => a + b, 0))
  const all = degree.reduce((a, b) => a + b, 0) || 1
  const group = ties.map((_, i) => i)
  const total = [...degree] // of the links of each group
  const get = (list: number[], i: number) => list[i] ?? 0
  for (let round = 0, moved = true; moved && round < MOST_ROUNDS; round++) {
    moved = false
    ties.forEach((to, i) => {
      const own = get(group, i)
      const links = new Map([[own, 0]])
      for (const [j, weight] of to)
        if (j !== i)
          links.set(get(group, j), (links.get(get(group, j)) ?? 0) + weight)
      total[own] = get(total, own) - get(degree, i)
      const gain = (g: number) =>
        (links.get(g) ?? 0) - (get(total, g) * get(degree, i)) / all
      let best = own
      for (const g of links.keys()) if (gain(g) > gain(best) + 1e-9) best = g
      total[best] = get(total, best) + get(degree, i)
      if (best === own) return
      group[i] = best
      moved = true
    })
  }
  return group
}

/** The group of each of `count` dots, numbered from 0. */
export function groupsOf(count: number, lines: [number, number][]): number[] {
  let ties: Weights = Array.from({ length: count }, () => new Map())
  const add = (to: Weights, a: number, b: number, weight: number) =>
    to[a]?.set(b, (to[a].get(b) ?? 0) + weight)
  for (const [a, b] of lines) {
    add(ties, a, b, 1)
    add(ties, b, a, 1)
  }
  let result = ties.map((_, i) => i)
  for (;;) {
    const found = gather(ties)
    const numbers = new Map([...new Set(found)].map((g, i) => [g, i]))
    const group = found.map(g => numbers.get(g) ?? 0)
    result = result.map(g => group[g] ?? 0)
    if (numbers.size === ties.length) return result
    // The groups are the dots of the next step.
    const next: Weights = Array.from({ length: numbers.size }, () => new Map())
    ties.forEach((to, i) => {
      for (const [j, weight] of to)
        add(next, group[i] ?? 0, group[j] ?? 0, weight)
    })
    ties = next
  }
}
