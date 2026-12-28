/** How a paper, an idea, a task and a note look as a row, and open. */
import { createElement } from 'react'
import {
  ActivityIcon,
  FileTextIcon,
  FolderIcon,
  LightbulbIcon,
  ScrollTextIcon,
  SquareCheckIcon,
} from 'lucide-react'
import type { TFunction } from 'i18next'
import { folderOf } from '@/lib/note-path'
import { runTitle } from '@/components/monitor/jobs/run-title'
import type { Idea, JobRecord, Project, Task } from '@/lib/tauri-bindings'
import { paperByline } from '@/pages/papers/format'
import type { LibraryRow } from '@/pages/papers/library'
import { openInLibrary } from '@/pages/papers/map/open-in-library'
import { shortDate } from '@/pages/tasks/dates'
import { useJobStore } from '@/store/job-store'
import { useUIStore } from '@/store/ui-store'
import { NoteAbout, PaperAbout, TextAbout } from './PreviewPane'
import type { Row } from './rows'

const ui = useUIStore.getState

export const paperRow = (paper: LibraryRow, t: TFunction): Row => ({
  id: `paper ${paper.id}`,
  icon: ScrollTextIcon,
  title: paper.title || t('library.untitled'),
  byline: paperByline(paper),
  about: createElement(PaperAbout, {
    zoteroKey: paper.zoteroKey,
    summary: paper.paper?.summary ?? '',
  }),
  run: () => openInLibrary(paper.id),
})

export const ideaRow = (idea: Idea, t: TFunction): Row => ({
  id: `idea ${idea.id}`,
  icon: LightbulbIcon,
  title: idea.title,
  byline: t(`ideas.status.${idea.status}`),
  about: createElement(TextAbout, { text: idea.description }),
  run: () => ui().openIdea(idea.id),
})

export function taskRow(
  task: Task,
  project: string,
  today: string | undefined,
  t: TFunction
): Row {
  const date = task.scheduledDate ?? task.dueDate
  const when = task.doneAt
    ? t('commandPalette.done')
    : date && shortDate(date, today)
  return {
    id: `task ${task.id}`,
    icon: SquareCheckIcon,
    title: task.title,
    byline: [project, when].filter(Boolean).join(', '),
    about: createElement(TextAbout, { text: task.note }),
    run: () => ui().openTask(task),
  }
}

export const runRow = (
  run: JobRecord,
  today: string | undefined,
  t: TFunction
): Row => ({
  id: `run ${run.id}`,
  icon: ActivityIcon,
  title: runTitle(run, t),
  // Without a title the script is in it already.
  byline: [run.aim ? run.name : '', shortDate(run.date, today)]
    .filter(Boolean)
    .join(', '),
  about: createElement(TextAbout, { text: run.result }),
  run: () => useJobStore.getState().showRun(run.id),
})

export const projectRow = (project: Project, t: TFunction): Row => ({
  id: `project ${project.id}`,
  icon: FolderIcon,
  title: project.name,
  byline: t('commands.openProject.description'),
  run: () => ui().selectProject(project.id),
})

export const noteRow = (path: string, title: Row['title']): Row => ({
  id: `note ${path}`,
  icon: FileTextIcon,
  title,
  byline: folderOf(path),
  about: createElement(NoteAbout, { path }),
  run: () => ui().openNote(path),
})
