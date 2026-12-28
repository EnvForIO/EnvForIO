/**
 * Paper constants and labels shared by the Library page and the idea Papers tab.
 */
import { inText, moment } from '@/lib/day-label'
import type { Paper, PaperRelation, ReadingStatus } from '@/lib/tauri-bindings'

export const READING_STATUSES: ReadingStatus[] = ['ToRead', 'Reading', 'Read']

export const READING_COLOR: Record<ReadingStatus, string> = {
  ToRead: 'var(--data-sand)',
  Reading: 'var(--data-blue)',
  Read: 'var(--finished)',
}

export const RELATIONS: PaperRelation[] = [
  'Inspiration',
  'Baseline',
  'Competing',
  'Reference',
]

export const RELATION_COLOR: Record<PaperRelation, string> = {
  Inspiration: 'var(--data-violet)',
  Baseline: 'var(--data-blue)',
  Competing: 'var(--data-terracotta)',
  Reference: 'var(--data-slate)',
}

/** The last word of a name. */
export const family = (name: string) => name.trim().split(/\s+/).pop() ?? name

/** "Vaswani", "Vaswani & Shazeer", "Vaswani et al." */
export function authorsShort(authors: string[]): string {
  if (authors.length === 0) return ''
  if (authors.length === 1) return family(authors[0] ?? '')
  if (authors.length === 2)
    return `${family(authors[0] ?? '')} & ${family(authors[1] ?? '')}`
  return `${family(authors[0] ?? '')} et al.`
}

/** "Vaswani et al., 2017, NeurIPS", skipping what is missing. */
export function paperByline(
  paper: Pick<Paper, 'authors' | 'year' | 'venue'>
): string {
  return [authorsShort(paper.authors), paper.year, paper.venue]
    .filter(part => part !== '' && part !== null)
    .join(', ')
}

/** "14:05", with the day when it was not today; for the middle of a sentence. */
export const syncedAt = (iso: string): string => inText(moment(Date.parse(iso)))
