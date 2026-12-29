/**
 * Before anything is typed: the last things that were opened, without the
 * one on screen and those deleted since.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useIdeas } from '@/api/ideas'
import { useNoteTree } from '@/api/notes'
import { useProjects } from '@/api/projects'
import { useFilteredTasks, useToday } from '@/api/tasks'
import { recentThings } from '@/lib/history/history'
import type { Thing } from '@/lib/history/recent'
import { noteName } from '@/lib/note-path'
import { NO_FILTER } from '@/pages/ideas/status'
import { useLibrary } from '@/pages/papers/use-library'
import { useSubmissions } from '@/api/submissions'
import { submissionRow } from '@/pages/submissions/around/palette'
import type { Group, Row } from './rows'
import { ideaRow, noteRow, paperRow, projectRow, taskRow } from './thing-rows'

const SHOWN = 5

export function useRecent(): Group {
  const { t } = useTranslation()
  const [things] = useState(recentThings) // as it was when the palette opened
  const { rows: papers } = useLibrary()
  const { data: ideas = [] } = useIdeas(NO_FILTER)
  const { data: tasks = [] } = useFilteredTasks('All', null)
  const { data: projects = [] } = useProjects()
  const today = useToday()
  const { data: notes } = useNoteTree()
  const { data: submissions = [] } = useSubmissions()

  const rowOf = (thing: Thing): Row | undefined => {
    switch (thing.kind) {
      case 'paper': {
        const paper = papers.find(p => p.id === thing.id)
        return paper && paperRow(paper, t)
      }
      case 'idea': {
        const idea = ideas.find(i => i.id === thing.id)
        return idea && ideaRow(idea, t)
      }
      case 'task': {
        const task = tasks.find(one => one.id === thing.id)
        const project = projects.find(p => p.id === task?.projectId)
        return task && taskRow(task, project?.name ?? '', today, t)
      }
      case 'project': {
        const project = projects.find(p => p.id === thing.id)
        return project && projectRow(project, t)
      }
      case 'submission': {
        const sent = submissions.find(s => s.id === thing.id)
        return sent && today ? submissionRow(sent, today, t) : undefined
      }
      case 'note':
        return notes?.notes.includes(thing.id)
          ? noteRow(thing.id, noteName(thing.id))
          : undefined
    }
  }
  const rows = things.flatMap(thing => rowOf(thing) ?? []).slice(0, SHOWN)
  return { id: 'recent', rank: 0, rows }
}
