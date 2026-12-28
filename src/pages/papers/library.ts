/**
 * The Library's list without the screen: Zotero's items and EnvForIO's own
 * papers as one list, searching it, and collections as a tree.
 */
import type {
  FileType,
  Paper,
  ZoteroCollection,
  ZoteroItem,
} from '@/lib/tauri-bindings'
import type { LibraryOrder, LibraryView } from '@/store/library-store'
import type { LibraryRef } from '@/api/zotero'
import { family } from './format'

export interface LibraryRow extends LibraryRef {
  id: string
  library: number | null // null: only in EnvForIO
  /** Shown only in its own library: elsewhere another copy stands for it. */
  isCopy: boolean
  fileType: FileType | null // a file without details
  title: string
  authors: string[]
  year: number | null
  venue: string
  hasPdf: boolean
  paper: Paper | null // EnvForIO's own part: status, notes, ideas
  text: string // what a search looks in
}

/** Small letters without accents, so "muller" finds "Müller". */
export function plain(text: string): string {
  const small = text.toLowerCase()
  // Most text is ASCII; normalizing 5,000 papers with long author lists is not free.
  return /^[\x20-\x7e]*$/.test(small)
    ? small
    : small.normalize('NFD').replace(/\p{M}/gu, '')
}

const searchText = (p: ZoteroItem | Paper, citationKey: string | null) =>
  plain(
    [
      p.title,
      p.authors.join(' '),
      p.venue,
      p.year ?? '',
      citationKey ?? '',
      p.doi ?? '',
      p.arxivId ?? '',
    ].join(' ')
  )

/** All of Zotero, then what is only in EnvForIO, last added first. */
export function libraryRows(
  items: ZoteroItem[],
  papers: Paper[]
): LibraryRow[] {
  const byId = new Map(papers.map(p => [p.id, p]))
  const paperOf = new Map(items.map(item => [item.key, item.paperId]))
  const dated = items.map(item => ({
    at: Date.parse(item.addedAt) || 0,
    row: {
      id: item.key,
      library: item.library,
      // Two copies can be two papers here (each was given notes before Zotero
      // knew they are the same): then both show.
      isCopy: item.copyOf !== null && paperOf.get(item.copyOf) === item.paperId,
      fileType: item.fileType,
      zoteroKey: item.key,
      paperId: item.paperId,
      title: item.title,
      authors: item.authors,
      year: item.year,
      venue: item.venue,
      hasPdf: item.hasPdf,
      paper: byId.get(item.paperId ?? -1) ?? null,
      text: searchText(item, item.citationKey),
    } as LibraryRow,
  }))
  const inZotero = new Set(items.map(item => item.paperId))
  for (const paper of papers) {
    if (inZotero.has(paper.id)) continue
    dated.push({
      at: Date.parse(paper.createdAt) || 0,
      row: {
        id: `paper-${paper.id}`,
        library: null,
        isCopy: false,
        fileType: null,
        zoteroKey: null,
        paperId: paper.id,
        title: paper.title,
        authors: paper.authors,
        year: paper.year,
        venue: paper.venue,
        hasPdf: false,
        paper,
        text: searchText(paper, null),
      },
    })
  }
  return dated.sort((a, b) => b.at - a.at).map(d => d.row)
}

/** `inCollection`: the keys of the items of the collection shown. */
export function inView(
  rows: LibraryRow[],
  view: LibraryView,
  inCollection: Set<string>
): LibraryRow[] {
  switch (view.kind) {
    case 'all':
      return rows.filter(r => !r.isCopy)
    case 'own':
      return rows.filter(r => r.zoteroKey === null)
    case 'status':
      return rows.filter(r => !r.isCopy && r.paper?.status === view.status)
    case 'library':
      return rows.filter(r => r.library === view.id)
    case 'collection':
      return rows.filter(r => inCollection.has(r.id))
  }
}

export const wordsOf = (query: string) =>
  plain(query).split(/\s+/).filter(Boolean)

/** The rows that have every word somewhere. */
export function search(rows: LibraryRow[], query: string): LibraryRow[] {
  const words = wordsOf(query)
  if (words.length === 0) return rows
  return rows.filter(row => words.every(word => row.text.includes(word)))
}

const inOrder = new Intl.Collator(undefined, {
  sensitivity: 'base',
  ignorePunctuation: true,
  numeric: true,
}).compare

/** The rows, which come last added first, in another order. What has no year
 *  or author goes last. */
export function sorted(rows: LibraryRow[], order: LibraryOrder): LibraryRow[] {
  if (order === 'added') return rows
  if (order === 'year')
    return [...rows].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
  const name = (row: LibraryRow) =>
    order === 'title' ? row.title : family(row.authors[0] ?? '')
  return rows
    .map(row => ({ row, name: name(row) }))
    .sort((a, b) =>
      a.name === '' || b.name === ''
        ? Number(a.name === '') - Number(b.name === '')
        : inOrder(a.name, b.name)
    )
    .map(r => r.row)
}

/** The few best matches for picking one: a title that starts so, then any title. */
export function bestMatches(
  rows: LibraryRow[],
  query: string,
  count: number
): LibraryRow[] {
  const typed = plain(query).trim()
  const rank = (row: LibraryRow) => {
    const at = plain(row.title).indexOf(typed)
    return at === 0 ? 0 : at > 0 ? 1 : 2
  }
  return search(rows, query)
    .map(row => ({ row, rank: rank(row) }))
    .sort((a, b) => a.rank - b.rank) // keeps last added first within a rank
    .slice(0, count)
    .map(r => r.row)
}

// ---------------------------------------------------------------------------
// Collections

export interface CollectionLine {
  collection: ZoteroCollection
  depth: number
  isParent: boolean
}

/** One library's collections, top to bottom, with only the `expanded` ones open. */
export function collectionLines(
  collections: ZoteroCollection[],
  expanded: string[]
): CollectionLine[] {
  const under = new Map<string | null, ZoteroCollection[]>()
  for (const c of collections)
    under.set(c.parent, [...(under.get(c.parent) ?? []), c])
  const lines: CollectionLine[] = []
  const add = (parent: string | null, depth: number) => {
    for (const collection of under.get(parent) ?? []) {
      const isParent = under.has(collection.key)
      lines.push({ collection, depth, isParent })
      if (isParent && expanded.includes(collection.key))
        add(collection.key, depth + 1)
    }
  }
  add(null, 0)
  return lines
}
