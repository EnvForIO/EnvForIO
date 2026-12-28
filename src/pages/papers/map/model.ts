/**
 * What the picture and the lists of a map share: labels, order, shade, the
 * user's own papers, and who is tied to whom.
 */
import type {
  MapContent,
  MapPaper,
  NearPaper,
  OwnedPaper,
  PaperMapTarget,
} from '@/lib/tauri-bindings'
import { authorsShort } from '../format'
import type { Years } from './shade'

export type MapSort = 'closeness' | 'year' | 'cited'
export const MAP_SORTS: MapSort[] = ['closeness', 'year', 'cited']

/** Closest, newest or most cited first. `near` comes closest first. */
export function sorted(near: NearPaper[], by: MapSort): NearPaper[] {
  if (by === 'closeness') return near
  return [...near].sort(
    (a, b) => (b.paper[by] ?? -Infinity) - (a.paper[by] ?? -Infinity)
  )
}

const WIDE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const LONGEST = 20 // letters of a name

const cut = (text: string) =>
  text.length > LONGEST ? `${text.slice(0, LONGEST - 1).trimEnd()}…` : text

/** "Lovelace, 2020". A Chinese name is short, and written whole. */
export function labelOf(paper: MapPaper): string {
  const first = paper.authors[0]?.trim() ?? ''
  const name = WIDE.test(first) ? first : (first.split(/\s+/).pop() ?? '')
  const label = [cut(name), paper.year].filter(Boolean).join(', ')
  return label || cut(paper.title)
}

const MOST_CITED = 8

/**
 * The order in which papers get their labels, and how many of them always
 * do: the centre, the user's own papers and the most cited ones.
 */
export function labelOrder(
  { centre, near }: MapContent,
  owned: OwnedPaper[]
): { ids: string[]; always: number } {
  const own = near
    .map(n => n.paper.workId)
    .filter(id => ownershipOf(owned, id) !== 'none')
  const famous = sorted(near, 'cited')
    .slice(0, MOST_CITED)
    .map(n => n.paper.workId)
  const first = new Set([centre.workId, ...own, ...famous])
  const ids = new Set([...first, ...near.map(n => n.paper.workId)])
  return { ids: [...ids], always: first.size }
}

/** "Lovelace et al., 2020, Leaves" */
export const bylineOf = (paper: MapPaper): string =>
  [authorsShort(paper.authors), paper.year, paper.venue]
    .filter(Boolean)
    .join(', ')

export const targetOf = (paper: MapPaper): PaperMapTarget => ({
  workId: paper.workId,
  doi: paper.doi,
  arxivId: paper.arxivId,
  title: paper.title,
})

export type Ownership = 'none' | 'library' | 'notes'

export function ownershipOf(owned: OwnedPaper[], id: string): Ownership {
  const own = owned.find(o => o.workId === id)
  if (!own) return 'none'
  return own.hasNotes ? 'notes' : 'library'
}

// ---------------------------------------------------------------------------
// Shade by year

export function yearsOf({ centre, near }: MapContent): Years | null {
  const years = [centre, ...near.map(n => n.paper)]
    .map(p => p.year)
    .filter(year => year !== null)
    .sort((a, b) => a - b)
  const to = years.at(-1)
  if (to === undefined) return null
  // One paper of 1905 would make all the others look the same.
  const from = years[Math.floor(years.length * 0.05)] ?? to
  return { from, to }
}
