/**
 * What an idea's Results list: the runs still going, then its ended runs and
 * the user's own entries together, newest first.
 */
import type { IdeaLog, JobRecord } from '@/lib/tauri-bindings'

export type Result =
  | { kind: 'running'; run: JobRecord }
  | { kind: 'run'; run: JobRecord }
  | { kind: 'entry'; entry: IdeaLog }

export function resultsOf(
  ideaId: number,
  running: JobRecord[], // on all machines
  runs: JobRecord[], // connected to the idea, newest first
  entries: IdeaLog[] // newest first
): Result[] {
  // Also one whose script's last run was for this idea: it is most likely too.
  const going = running.filter(
    run => run.idea?.id === ideaId || run.suggestedIdea?.id === ideaId
  )
  const ended = runs.filter(run => !going.some(({ id }) => id === run.id))
  // A day's runs stand above what was written then (sorting keeps the order).
  const dated = [
    ...ended.map(run => ({ date: run.date, item: { kind: 'run', run } })),
    ...entries.map(entry => ({
      date: entry.date,
      item: { kind: 'entry', entry },
    })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  return [
    ...going.map(run => ({ kind: 'running', run }) as const),
    ...dated.map(({ item }) => item as Result),
  ]
}

/** How many of the runs that were judged worked. */
export function workedOf(runs: JobRecord[]): { worked: number; of: number } {
  const judged = runs.filter(run => run.outcome !== null)
  const worked = judged.filter(run => run.outcome === 'Worked').length
  return { worked, of: judged.length }
}
