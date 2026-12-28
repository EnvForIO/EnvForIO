/**
 * What the picture and the lists of a map share: labels, order, years, and
 * who cites whom.
 */
import type { LibraryMap, MapPaper, MapTarget } from '@/lib/tauri-bindings'
import { authorsShort } from '../format'
import type { Years } from './shade'

export type MapSort = 'closeness' | 'year' | 'citedHere'
export const MAP_SORTS: MapSort[] = ['closeness', 'year', 'citedHere']

/** Closest, newest or most cited first. `papers` come closest first. */
export function sorted(papers: MapPaper[], by: MapSort): MapPaper[] {
  if (by === 'closeness') return papers
  return [...papers].sort((a, b) => (b[by] ?? -Infinity) - (a[by] ?? -Infinity))
}

const WIDE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const LINE = 24 // letters in a line of a label
const LINES = 2

// Words a cut title must not end with.
const LOOSE =
  /(\s(a|an|the|of|for|in|on|to|by|with|and|via|using|from|at|over))+$/i

const lengthOf = (text: string) =>
  [...text].reduce((sum, c) => sum + (WIDE.test(c) ? 2 : 1), 0)

/** A title's name for the paper, if it starts with one: "nnU-Net: a self-…". */
function nameIn(title: string): string {
  const [name = ''] = title.split(/:\s|\s[–—]\s|：/)
  const isName = name !== title && lengthOf(name) <= LINE * LINES
  return isName && lengthOf(name) > 2 ? name : title
}

/**
 * What a paper is known by on the map: its title, short, in up to two lines.
 * Not authors and year: those do not tell what it is about.
 */
export function labelOf({ title }: MapPaper): string[] {
  const name = nameIn(title.trim())
  // Words, and characters where there are no spaces between words.
  const parts = name.match(WIDE.test(name) ? /[\w-]+|\S|\s/g : /\S+/g) ?? []
  const space = WIDE.test(name) ? '' : ' '
  const lines: string[] = []
  for (const part of parts) {
    const line = lines.at(-1)
    const longer = line === undefined ? part : line + space + part
    if (line !== undefined && lengthOf(longer) <= LINE)
      lines[lines.length - 1] = longer
    else if (lines.length < LINES) lines.push(part)
    else {
      lines[LINES - 1] = `${(lines[LINES - 1] ?? '').replace(LOOSE, '')}…`
      break
    }
  }
  return lines
}

const MOST_CITED = 8

/**
 * The order in which papers get their labels, and how many of them always
 * do: the centre, those with notes and the most cited ones. In a folder those
 * tied to none have none: their title shows when they are pointed at.
 */
export function labelOrder({ centre, papers, links }: LibraryMap): {
  ids: string[]
  always: number
} {
  const famous = sorted(papers, 'citedHere')
    .filter(p => p.citedHere > 0)
    .slice(0, MOST_CITED)
  const noted = papers.filter(p => p.hasNotes)
  const first = new Set([...noted, ...famous].map(p => p.id))
  if (centre !== null) first.delete(centre)
  const always = [...(centre === null ? [] : [centre]), ...first]
  const tied = new Set(links.flatMap(link => [link.a, link.b]))
  const others = papers.filter(p => centre !== null || tied.has(p.id))
  const ids = new Set([...always, ...others.map(p => p.id)])
  return { ids: [...ids], always: always.length }
}

/** "Lovelace et al., 2020, Leaves" */
export const bylineOf = (
  paper: Pick<MapPaper, 'authors' | 'year' | 'venue'>
): string =>
  [authorsShort(paper.authors), paper.year, paper.venue]
    .filter(Boolean)
    .join(', ')

/** The papers one cites and those that cite it, as far as they are on the map. */
export function citations(
  { papers, links }: LibraryMap,
  id: string
): { cites: MapPaper[]; citedBy: MapPaper[] } {
  const lines = links.filter(link => link.cites)
  const to = new Set(lines.filter(l => l.a === id).map(l => l.b))
  const from = new Set(lines.filter(l => l.b === id).map(l => l.a))
  return {
    cites: papers.filter(p => to.has(p.id)),
    citedBy: papers.filter(p => from.has(p.id)),
  }
}

const OWN = /^paper-(\d+)$/

/** A row of the Library as the backend names it. */
export function targetOf(id: string): MapTarget {
  const own = OWN.exec(id)
  return own ? { paper: Number(own[1]) } : { item: id }
}

export const paperIdOf = (id: string): number | null => {
  const own = OWN.exec(id)
  return own ? Number(own[1]) : null
}

export function yearsOf(papers: MapPaper[]): Years | null {
  const years = papers
    .map(p => p.year)
    .filter(year => year !== null)
    .sort((a, b) => a - b)
  const to = years.at(-1)
  if (to === undefined) return null
  // One paper of 1905 would make all the others look the same.
  const from = years[Math.floor(years.length * 0.05)] ?? to
  return { from, to }
}
