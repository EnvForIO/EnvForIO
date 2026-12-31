/**
 * The palette's last rows: what was typed as a new task for today, or as a
 * new idea. A message says it was added and opens it.
 */
import { useTranslation } from 'react-i18next'
import { PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useCreateIdea } from '@/api/ideas'
import { errorText } from '@/api/papers'
import { useTaskMutation, useToday } from '@/api/tasks'
import { addTypedTask } from '@/lib/add-typed-task'
import { notice } from '@/lib/notice'
import { dateWith } from '@/pages/tasks/dates'
import { readTitle } from '@/pages/tasks/read-title'
import { useUIStore } from '@/store/ui-store'
import type { Group } from './rows'
import { inRow } from '@/i18n/words'

export function useNewThings(search: string): Group {
  const { t } = useTranslation()
  const createTask = useTaskMutation(addTypedTask)
  const createIdea = useCreateIdea()
  const today = useToday()
  const title = search.trim()
  // What will be added, before it is: "due Fri, 2h" is off the title.
  const read = readTitle(title, today)
  const date = read.due ?? read.doOn
  const when =
    date === null
      ? t('tasks.view.MyDay')
      : dateWith(t, read.due ? 'due' : 'doOn', date, today)

  // Promises, not mutate's callbacks: the palette is closed by then.
  const tell = <T>(added: Promise<T>, message: string, open: (it: T) => void) =>
    void added.then(
      it =>
        notice(message, {
          action: { label: t('commandPalette.open'), onClick: () => open(it) },
        }),
      error => toast.error(errorText(error))
    )

  return {
    id: 'new',
    rank: Infinity,
    rows:
      title === ''
        ? []
        : [
            {
              id: 'new task',
              action: t('commandPalette.add'),
              shortcut: 'CmdOrCtrl+Enter',
              icon: PlusIcon,
              title: t('commandPalette.addTask', { title: read.title }),
              byline: inRow(when, read.estimate),
              run: () =>
                tell(
                  createTask.mutateAsync(title),
                  t('commandPalette.taskAdded', { title: read.title }),
                  task => useUIStore.getState().openTask(task)
                ),
            },
            {
              id: 'new idea',
              action: t('commandPalette.add'),
              icon: PlusIcon,
              title: t('commandPalette.addIdea', { title }),
              byline: t('ideas.title'),
              run: () =>
                tell(
                  createIdea.mutateAsync(title),
                  t('commandPalette.ideaAdded', { title }),
                  idea => useUIStore.getState().openIdea(idea.id)
                ),
            },
          ],
  }
}
