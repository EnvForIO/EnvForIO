/**
 * The Tasks card: the events and tasks of one day, today until the month picks
 * another, with an add box; today's are My Day's.
 */
import { useTranslation } from 'react-i18next'
import { useCreateDayTask, useDayTasks } from '@/api/tasks'
import { isEnter } from '@/lib/keys'
import { topTasks } from '@/pages/tasks/nest'
import { CardEvents } from './CardEvents'
import { CardRow } from './CardRow'
import { useTaskDraft } from './use-task-draft'

export function CardTasks({ day }: { day: string }) {
  const { t } = useTranslation()
  const tasks = topTasks(useDayTasks(day).data ?? [])
  const createTask = useCreateDayTask()
  const [draft, setDraft] = useTaskDraft()

  const add = () => {
    const title = draft.trim()
    if (title === '') return
    createTask.mutate({ title, date: day })
    setDraft('')
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CardEvents key={day} day={day} isEmpty={tasks.length === 0} />
        {tasks.map(task => (
          <CardRow key={task.id} task={task} day={day} />
        ))}
      </div>
      <input
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => isEnter(e) && add()}
        placeholder={t('tasks.addPlaceholder')}
        className="mt-2 rounded-lg bg-foreground/8 px-3 py-1.5 outline-none placeholder:text-muted-foreground"
      />
    </>
  )
}
