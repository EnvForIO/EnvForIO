/** Made-up papers for the tests of this folder. */
import type { MapPaper } from '@/lib/tauri-bindings'

export const paper = (
  workId: string,
  fields: Partial<MapPaper> = {}
): MapPaper => ({
  workId,
  title: `Paper ${workId}`,
  authors: ['Ada Lovelace', 'Charles Babbage', 'Mary Somerville'],
  year: 2020,
  venue: 'Leaves',
  doi: null,
  arxivId: null,
  url: `https://openalex.org/${workId}`,
  summary: '',
  cited: 10,
  ...fields,
})
