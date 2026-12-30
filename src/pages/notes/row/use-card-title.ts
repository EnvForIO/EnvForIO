/** A run, a paper or an idea in the row, and what it is called. */
import { useTranslation } from 'react-i18next'
import { useIdea } from '@/api/ideas'
import { useRun } from '@/api/jobs'
import { usePaper } from '@/api/papers'
import { runTitle } from '@/components/monitor/jobs/run-title'
import type { RowThing } from '@/store/note-row'

export type Card = Exclude<RowThing, { kind: 'note' }>

/** null while it is not known. */
export function useCardTitle({ kind, id }: Card): string | null {
  const { t } = useTranslation()
  const of = (its: Card['kind']) => (kind === its ? id : null)
  const { data: run } = useRun(of('run') ?? 0, kind === 'run')
  const { data: paper } = usePaper(of('paper'))
  const { data: idea } = useIdea(of('idea'))
  if (kind === 'run') return run ? runTitle(run, t) : null
  if (kind === 'idea') return idea?.title ?? null
  return paper ? paper.title || t('library.untitled') : null
}
