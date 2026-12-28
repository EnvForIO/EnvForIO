/**
 * The bar for the tasks picked on a page, from two on: plan them for today,
 * tomorrow or a typed day, move them to a project, tick or delete them.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjects } from '@/api/projects'
import { ColorOption } from '@/components/PropertyRow'
import { SelectionBar } from '@/components/SelectionBar'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useHasMany, usePickedTasks } from '@/store/picked-tasks-store'
import { formatDate } from './dates'
import { rowOf } from './row-focus'
import { useManyActions } from './useManyActions'

export function PickedTasksBar() {
  return useHasMany() && <Bar />
}

function Bar() {
  const { t } = useTranslation()
  const actions = useManyActions()
  // The rows' keys reach all of them through here.
  useEffect(() => {
    const keys: Record<string, () => unknown> = {
      ' ': actions.toggleDone,
      t: actions.planToday,
      s: actions.toggleStar,
      Delete: actions.remove,
    }
    usePickedTasks.setState({ runKey: key => void keys[key]?.() })
    return () => usePickedTasks.setState({ runKey: null })
  })
  const clear = () => {
    const { selection, clear } = usePickedTasks.getState()
    const row = rowOf(Number(selection.cursor))
    clear()
    // The bar goes, and the focus with it, if it was there.
    if (document.activeElement?.closest('[role="toolbar"]')) row?.focus()
  }
  const button = (label: string, run: () => unknown) => (
    <Button size="sm" variant="ghost" className="px-2" onClick={() => run()}>
      {label}
    </Button>
  )
  return (
    <SelectionBar
      said={t('selection.count', { count: actions.count })}
      onClear={clear}
    >
      {button(t('tasks.today'), actions.planToday)}
      {button(t('tasks.tomorrow'), actions.planTomorrow)}
      <DatePicker onChange={date => date && actions.plan(formatDate(date))}>
        <Button size="sm" variant="ghost" className="px-2">
          {t('tasks.pickDate')}
        </Button>
      </DatePicker>
      <ProjectChoice actions={actions} />
      {button(
        actions.allDone ? t('tasks.many.notDone') : t('tasks.many.done'),
        actions.toggleDone
      )}
      {button(t('tasks.many.delete'), actions.remove)}
    </SelectionBar>
  )
}

function ProjectChoice({
  actions,
}: {
  actions: ReturnType<typeof useManyActions>
}) {
  const { t } = useTranslation()
  const { data: projects = [] } = useProjects()
  const button = (
    <Button
      size="sm"
      variant="ghost"
      className="px-2"
      whyDisabled={actions.whyNotMoved}
    >
      {t('tasks.project')}
    </Button>
  )
  if (actions.whyNotMoved) return button
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="max-h-80 max-w-72">
        <DropdownMenuItem onSelect={() => actions.move(null)}>
          {t('tasks.noProject')}
        </DropdownMenuItem>
        {projects
          .filter(project => !project.isArchived)
          .map(project => (
            <DropdownMenuItem
              key={project.id}
              onSelect={() => actions.move(project)}
            >
              <ColorOption color={project.color} label={project.name} />
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
