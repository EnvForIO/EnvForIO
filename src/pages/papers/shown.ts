/**
 * What a paper's page shows: a paper of EnvForIO, or a Zotero item it has
 * nothing of its own about yet (then without an id and a status).
 */
import type { Paper, ZoteroItemDetail } from '@/lib/tauri-bindings'

export type ShownPaper = Pick<
  Paper,
  | 'title'
  | 'authors'
  | 'year'
  | 'venue'
  | 'doi'
  | 'arxivId'
  | 'summary'
  | 'notes'
> & { id: number | null; status: Paper['status'] | null }

export function shownItem({
  item,
  summary,
  paper,
}: ZoteroItemDetail): ShownPaper {
  return paper ?? { ...item, id: null, status: null, summary, notes: '' }
}
