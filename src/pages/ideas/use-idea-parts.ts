/**
 * Everything an idea's page shows below its title, once all of it is there:
 * parts that arrive one after the other would push each other down. The
 * answers come from the database on this PC, within a few milliseconds.
 */
import {
  useIdeaLinks,
  useIdeaLogs,
  useIdeaNotes,
  useIdeaProblems,
  useIdeaSteps,
  useIdeaTodos,
} from '@/api/ideas'
import { useIdeaJobs, useRunningJobs } from '@/api/jobs'
import { useLinkingNotes } from '@/api/notes'
import { useIdeaPapers } from '@/api/papers'

const EVERY = 60_000 // ms; the readings in the background are a minute apart

export function useIdeaParts(id: number) {
  const steps = useIdeaSteps(id)
  const running = useRunningJobs(EVERY)
  const runs = useIdeaJobs(id)
  const entries = useIdeaLogs(id)
  const questions = useIdeaProblems(id)
  const todos = useIdeaTodos(id)
  const notes = useIdeaNotes(id)
  const papers = useIdeaPapers(id)
  const linking = useLinkingNotes({ type: 'Idea', id })
  const links = useIdeaLinks(id)
  const all = [steps, running, runs, entries, questions, todos, notes, papers]
  // One that cannot be read (the notes folder is gone, say) keeps back none
  // of the others.
  if ([...all, linking, links].some(query => query.isPending)) return null
  return {
    steps: steps.data ?? [],
    running: running.data ?? [],
    runs: runs.data ?? [],
    entries: entries.data ?? [],
    questions: questions.data ?? [],
    todos: todos.data ?? [],
    notes: notes.data, // undefined: not read, so not to be written over
    papers: papers.data ?? [],
    linking: linking.data ?? [],
    links: links.data ?? [],
  }
}

export type IdeaParts = NonNullable<ReturnType<typeof useIdeaParts>>
