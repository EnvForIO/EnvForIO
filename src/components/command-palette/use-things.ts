/**
 * The papers, ideas, submissions, tasks and runs that have every typed word, and the notes with
 * them in their name; the best few of each. Everything but the notes
 * and runs is already in memory once the palette is open, so it is there with the key
 * that was pressed. What a note or an idea says is found as a sentence instead
 * (`use-sentences.ts`).
 */
import { useTranslation } from 'react-i18next'
import { createElement } from 'react'
import { useIdeas } from '@/api/ideas'
import { EVERY_RUN, usePastJobs } from '@/api/jobs'
import { useNoteSearch } from '@/api/notes'
import { useProjects } from '@/api/projects'
import { useFilteredTasks, useToday } from '@/api/tasks'
import { Parts } from '@/components/Parts'
import { bestOf, rankOf } from '@/lib/commands/match'
import type { Task, TextPart } from '@/lib/tauri-bindings'
import { NO_FILTER } from '@/pages/ideas/status'
import { bestMatches } from '@/pages/papers/library'
import { useLibrary } from '@/pages/papers/use-library'
import { useSubmissionGroup } from '@/pages/submissions/around/palette'
import type { Group } from './rows'
import { ideaRow, noteRow, paperRow, runRow, taskRow } from './thing-rows'

export const EACH = 5 // rows of a kind

const text = (parts: TextPart[]) => parts.map(part => part.text).join('')

export function useThings(search: string): Group[] {
  const { t } = useTranslation()
  const { rows: papers } = useLibrary()
  const { data: ideas = [] } = useIdeas(NO_FILTER)
  const { data: tasks = [] } = useFilteredTasks('All', null)
  const { data: projects = [] } = useProjects()
  const today = useToday()
  const { data: notes } = useNoteSearch(search)
  // By title, result, script, machine and idea, newest first.
  const { data: runs = [] } = usePastJobs({ ...EVERY_RUN, search }, EACH)
  const submissions = useSubmissionGroup(search, EACH)
  if (search.trim() === '') return []

  const projectOf = (task: Task) =>
    projects.find(p => p.id === task.projectId)?.name ?? ''

  // What is in several libraries shows once.
  const foundPapers = bestMatches(
    papers.filter(paper => !paper.isCopy),
    search,
    EACH
  )
  const foundIdeas = bestOf(
    ideas,
    search,
    idea => ({
      name: idea.title,
      about: [
        t(`ideas.status.${idea.status}`),
        ...idea.tags.map(tag => tag.name),
        idea.venue,
      ].join(' '),
    }),
    EACH
  )
  const foundTasks = bestOf(
    // Finished ones only after the open ones that match as well.
    [...tasks].sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt)),
    search,
    task => ({
      name: task.title,
      about: [projectOf(task), task.parentTitle, task.note].join(' '),
    }),
    EACH
  )
  const foundNotes = (notes?.hits ?? [])
    .filter(hit => rankOf(text(hit.name), '', search) !== null)
    .slice(0, EACH)
  const [paper] = foundPapers
  const [note] = foundNotes

  return [
    {
      id: 'papers',
      rank: (paper && rankOf(paper.title, paper.text, search)) ?? 4,
      rows: foundPapers.map(paper => paperRow(paper, t)),
    },
    {
      id: 'ideas',
      rank: foundIdeas[0]?.rank ?? 4,
      rows: foundIdeas.map(({ thing }) => ideaRow(thing, t)),
    },
    submissions,
    {
      id: 'tasks',
      rank: foundTasks[0]?.rank ?? 4,
      rows: foundTasks.map(({ thing }) =>
        taskRow(thing, projectOf(thing), today, t)
      ),
    },
    {
      id: 'runs',
      rank:
        (runs[0] && rankOf(`${runs[0].aim} ${runs[0].name}`, '', search)) ?? 4,
      rows: runs.map(run => runRow(run, today, t)),
    },
    {
      id: 'notes',
      rank: (note && rankOf(text(note.name), '', search)) ?? 4,
      rows: foundNotes.map(hit =>
        noteRow(
          hit.path,
          createElement(Parts, { parts: hit.name, hitClass: 'font-semibold' })
        )
      ),
    },
  ]
}
