/**
 * Results of an idea: its runs with what they showed, running ones first, and
 * the user's own dated entries among them. The latest few, then "12 older".
 */
import { useTranslation } from 'react-i18next'
import type { IdeaLog, JobRecord } from '@/lib/tauri-bindings'
import { AddResult } from './AddResult'
import { AddLine, Part, Rest } from './Part'
import { type Line, split } from './parts'
import { EntryRow, ResultRow } from './ResultRow'
import { RunningRow } from './RunningRow'
import { resultsOf, workedOf, type Result } from './results'

const SHOWN = 5

export function IdeaResults({
  ideaId,
  running,
  runs,
  entries,
  line,
}: {
  ideaId: number
  running: JobRecord[]
  runs: JobRecord[]
  entries: IdeaLog[]
  line: Line
}) {
  const { t } = useTranslation()
  const results = resultsOf(ideaId, running, runs, entries)
  if (results.length === 0 && line.focus === null) return null
  const [latest, older] = split(results, SHOWN)
  const judged = workedOf(runs)

  const row = (result: Result) =>
    result.kind === 'entry' ? (
      <EntryRow key={`entry-${result.entry.id}`} entry={result.entry} />
    ) : result.kind === 'running' ? (
      <RunningRow key={result.run.id} run={result.run} ideaId={ideaId} />
    ) : (
      <ResultRow key={result.run.id} run={result.run} />
    )

  return (
    <Part
      name="log"
      title={t('ideas.section.log')}
      note={judged.of > 0 ? t('ideas.worked', judged) : undefined}
      onAdd={line.open}
    >
      {line.focus !== null && (
        <AddLine focus={line.focus} onEmpty={line.close}>
          <AddResult ideaId={ideaId} running={running} />
        </AddLine>
      )}
      {latest.map(row)}
      {older.length > 0 && (
        <Rest label={t('ideas.older', { count: older.length })}>
          {older.map(row)}
        </Rest>
      )}
    </Part>
  )
}
