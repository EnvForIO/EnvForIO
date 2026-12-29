/** The graph as dots and lines, for `components/map`. */
import type { Picture } from '@/components/map/picture'
import { DIM } from '@/components/map/scene'
import { titleLines } from '@/components/map/title-lines'
import { FEW, MANY } from './arrange'
import { foldersOf, isLoose, linksOf, type Thing, type Web } from './model'
import type { Places } from './places'

const HUBS = [10, 20] as const // so many have their names in any case
const FOUND = 12
const FAINT = 0.14 // what a search did not find
const INK = [0.1, 0.4] as const // of a line; the more there are, the paler
const NEAR = 130 // px; a longer line among many is paler still
const NAMED = 2.1 // px, the radius on screen from which a dot has its name

export function pictureOf(
  web: Web,
  places: Places,
  centre: string | null,
  finds: ((thing: Thing) => boolean) | null,
  nameOf: (thing: Thing) => string // for the pointer
): Picture {
  const { things, ties } = web
  const hubs = Math.min(HUBS[1], Math.max(HUBS[0], things.length / 100))
  const byLinks = [...things].sort((a, b) => linksOf(b) - linksOf(a))
  const found = finds ? byLinks.filter(finds) : []
  const first = new Set([
    ...things.filter(thing => thing.id === centre),
    ...found.slice(0, FOUND),
    ...(finds ? [] : byLinks.slice(0, hubs).filter(t => linksOf(t) > 2)),
  ])
  const folders = foldersOf(things)
  const ends = foldersOf(things, true)
  const isBare = ties.length === 0 // nothing to stand back from
  const ink = Math.sqrt(30 / Math.max(1, ties.length))
  const isTooMany = things.filter(isLoose).length > FEW && !isBare
  const names = new Set([
    ...first,
    ...found,
    ...(finds ? [] : byLinks.filter(t => !(isTooMany && isLoose(t)))),
  ])
  const pairs = new Set<string>() // a line for both ways
  return {
    centre,
    dots: things.flatMap(thing => {
      const place = places.get(thing.id)
      if (!place) return []
      const rest = isLoose(thing) && !isBare ? DIM : 1
      return {
        ...place,
        title: [nameOf(thing), folders.get(thing.id)]
          .filter(Boolean)
          .join(', '),
        label: [
          ...titleLines(thing.name),
          ...titleLines(ends.get(thing.id) ?? '').slice(0, 1),
        ],
        kind: thing.kind,
        tone: null,
        hasRing: false,
        isHollow: thing.kind === 'missing',
        rest: finds ? (finds(thing) ? 1 : FAINT) : rest,
      }
    }),
    lines: ties.flatMap(({ from, to }) => {
      const [a, b] = from < to ? [from, to] : [to, from]
      const pair = `${a}\n${b}`
      if (pairs.has(pair)) return []
      pairs.add(pair)
      const [p, q] = [places.get(a), places.get(b)]
      const length = p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0
      const far = things.length > MANY ? Math.min(1, NEAR / length) : 1
      return {
        a,
        b,
        strength: 0.5,
        ink: Math.min(INK[1], Math.max(INK[0], ink)) * far,
        least: 0.6,
      }
    }),
    names: {
      ids: [...names].map(thing => thing.id),
      always: first.size,
      from: NAMED,
    },
  }
}
