/**
 * A task's properties in the details pane, one per line: project, the day to
 * do it, its deadline and its estimate.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useProjects } from '@/api/projects'
import { useSaveTask, useSetTaskProject, useToday } from '@/api/tasks'
import { FieldInput } from '@/components/FieldInput'
import {
  ColorOption,
  PropertyNote,
  PropertyRow,
} from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDraft } from '@/hooks/use-draft'
import { checkMinutes } from '@/lib/checks'
import { formatMinutes } from '@/lib/duration'
import type { Task } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { formatDate, isOverdue, parseDate } from './dates'

export function TaskProperties({ task }: { task: Task }) {
  const { t } = useTranslation()
  const today = useToday()
  const save = useSaveTask(task.id)
  const estimate = useDraft(
    task.estimateMinutes === null ? '' : formatMinutes(task.estimateMinutes),
    text => save({ estimate: text.trim() || null }),
    checkMinutes
  )
  const dates = [
    {
      key: 'scheduledDate',
      label: t('tasks.doOn'),
      value: task.scheduledDate,
      add: t('tasks.addDoOn'),
    },
    {
      key: 'dueDate',
      label: t('tasks.due'),
      value: task.dueDate,
      add: t('tasks.addDueDate'),
    },
  ]

  return (
    <div className="flex flex-col">
      <PropertyRow label={t('tasks.project')}>
        <ProjectChoice task={task} />
      </PropertyRow>
      {dates.map(({ key, label, value, add }) => (
        <PropertyRow key={key} label={label}>
          <DatePicker
            value={value ? parseDate(value) : undefined}
            onChange={d => void save({ [key]: d ? formatDate(d) : null })}
            placeholder={add}
            className={cn(
              QUIET_CONTROL,
              'w-fit',
              !value && 'text-muted-foreground',
              // Red as in the list.
              key === 'dueDate' &&
                task.doneAt === null &&
                isOverdue(value, today) &&
                'text-destructive'
            )}
          />
        </PropertyRow>
      ))}
      <PropertyRow label={t('tasks.estimate')}>
        <FieldInput
          field={estimate}
          isMinutes
          placeholder={t('tasks.addEstimate')}
          aria-label={t('tasks.estimate')}
          className={QUIET_CONTROL}
          noteClassName="px-2 pb-1.5"
        />
        {task.subtaskCount > 0 && (
          <PropertyNote>{t('tasks.budgetHint')}</PropertyNote>
        )}
      </PropertyRow>
    </div>
  )
}

const NONE = 'none'

/** A subtask is where its task is, and a todo where its idea is. */
function ProjectChoice({ task }: { task: Task }) {
  const { t } = useTranslation()
  const { data: projects = [] } = useProjects()
  const setProject = useSetTaskProject()
  const project = projects.find(p => p.id === task.projectId)

  if (task.parentId !== null || task.ideaId !== null)
    return (
      <span
        className={cn(
          'max-w-full px-2 text-sm/8',
          !project && 'text-muted-foreground'
        )}
      >
        {project ? (
          <ColorOption color={project.color} label={project.name} />
        ) : (
          t('tasks.noProject')
        )}
      </span>
    )

  const move = (value: string) =>
    setProject.mutate(
      { id: task.id, projectId: value === NONE ? null : Number(value) },
      { onError: error => toast.error(errorText(error)) }
    )
  return (
    <Select value={project ? String(project.id) : NONE} onValueChange={move}>
      <SelectTrigger
        size="sm"
        aria-label={t('tasks.project')}
        className={cn(
          QUIET_CONTROL,
          'max-w-full',
          !project && 'text-muted-foreground'
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{t('tasks.noProject')}</SelectItem>
        {projects
          .filter(p => !p.isArchived || p.id === task.projectId)
          .map(p => (
            <SelectItem key={p.id} value={String(p.id)}>
              <ColorOption color={p.color} label={p.name} />
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}
