/** Made-up papers and maps for the tests of this folder. */
import type { LibraryMap, MapPaper } from '@/lib/tauri-bindings'

export const paper = (
  id: string,
  fields: Partial<MapPaper> = {}
): MapPaper => ({
  id,
  title: `Paper ${id}`,
  authors: ['Ada Lovelace', 'Charles Babbage', 'Mary Somerville'],
  year: 2020,
  venue: 'Leaves',
  citedHere: 1,
  hasNotes: false,
  closeness: 0,
  ...fields,
})

/** The first paper in the centre, if there is to be one. */
export const mapOf = (
  papers: MapPaper[],
  links: LibraryMap['links'] = [],
  hasCentre = true
): LibraryMap => ({
  centre: hasCentre ? (papers[0]?.id ?? null) : null,
  papers,
  total: papers.length,
  links,
  hasCitations: true,
})
