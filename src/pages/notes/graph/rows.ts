/** The list beside the graph: its rows, and around one thing its groups. */
import type { Sort } from './graph-store'
import { foldersOf, linksOf, stepsFrom, type Thing, type Web } from './model'

export type Group = 'to' | 'from' | 'both' | 'far'
export type Row =
  { group: Group } | { thing: Thing; where: string /* '' if its name is one */ }

const order = new Intl.Collator(undefined, { numeric: true })
const byName = (a: Thing, b: Thing) =>
  order.compare(a.name, b.name) || order.compare(a.folder, b.folder)
const byLinks = (a: Thing, b: Thing) => linksOf(b) - linksOf(a) || byName(a, b)

export function rowsOf(
  web: Web,
  centre: string | null,
  sort: Sort,
  finds: ((thing: Thing) => boolean) | null
): Row[] {
  const folders = foldersOf(web.things)
  const rows = (things: Thing[]): Row[] =>
    [...things].sort(sort === 'name' ? byName : byLinks).map(thing => ({
      thing,
      where: folders.get(thing.id) ?? '',
    }))
  const shown = finds ? web.things.filter(finds) : web.things
  if (centre === null) return rows(shown)

  const to = new Set(web.ties.filter(t => t.from === centre).map(t => t.to))
  const from = new Set(web.ties.filter(t => t.to === centre).map(t => t.from))
  const steps = stepsFrom(web, centre, 2)
  const groupOf = ({ id }: Thing): Group | null => {
    if (id === centre) return null
    if (to.has(id)) return from.has(id) ? 'both' : 'to'
    return from.has(id) ? 'from' : steps.has(id) ? 'far' : null
  }
  const groups: Group[] = ['to', 'from', 'both', 'far']
  return [
    ...rows(shown.filter(thing => thing.id === centre)),
    ...groups.flatMap(group => {
      const these = shown.filter(thing => groupOf(thing) === group)
      return these.length === 0 ? [] : [{ group }, ...rows(these)]
    }),
  ]
}
