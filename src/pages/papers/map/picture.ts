/** A map of papers as dots and lines, for `components/map`. */
import type { Picture } from '@/components/map/picture'
import { DIM } from '@/components/map/scene'
import type { LibraryMap } from '@/lib/tauri-bindings'
import { layoutMap } from './layout'
import { linesOf } from './lines'
import { labelOf, labelOrder, yearsOf } from './model'
import { toneOf } from './shade'

export function pictureOf(map: LibraryMap): Picture {
  const { centre, papers, links } = map
  const places = new Map(layoutMap(map).map(place => [place.id, place]))
  const years = yearsOf(papers)
  const tied = new Set(links.flatMap(link => [link.a, link.b]))
  return {
    centre,
    dots: papers.flatMap(paper => {
      const place = places.get(paper.id)
      if (!place) return []
      // Without a line, beside a map that has some: there, but quiet.
      const isLoose = tied.size > 0 && !tied.has(paper.id) && !paper.hasNotes
      return {
        ...place,
        title: paper.title,
        label: labelOf(paper),
        kind: null,
        tone: toneOf(paper.year, years),
        hasRing: paper.hasNotes,
        isHollow: false,
        rest: isLoose && centre === null ? DIM : 1,
      }
    }),
    lines: linesOf(links).map(({ a, b, strength, cites, weight }) => ({
      a,
      b,
      strength,
      // Fainter where the two are only about the same thing.
      ink: (cites ? 0.16 : 0.05) + 0.2 * weight,
      least: cites ? 1 : 0.5,
    })),
    names: { ...labelOrder(map), from: 0 },
  }
}
