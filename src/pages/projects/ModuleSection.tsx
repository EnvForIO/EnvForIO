/**
 * One module of a project (or the ungrouped tasks): its name, its tasks,
 * and an add row that takes a title and an optional estimate ("1h30m").
 * Double-click the name to rename; the bin deletes the module. A module's
 * end date makes it a phase, and its budget ("40h") counts for its tasks
 * without an estimate.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2Icon } from 'lucide-react'
import {
  useDeleteModule,
  useRenameModule,
  useSetModulePhase,
} from '@/api/projects'
import { useToday } from '@/api/tasks'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { tellFailed } from '@/api/saves'
import { FieldInput } from '@/components/FieldInput'
import { IconButton } from '@/components/IconButton'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { useDraft } from '@/hooks/use-draft'
import { checkMinutes } from '@/lib/checks'
import { formatMinutes } from '@/lib/duration'
import { tip } from '@/lib/tip'
import type { Module, Task } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { formatDate, fullDate, parseDate, phaseEnd } from '@/pages/tasks/dates'
import { groupMinutes, nest } from '@/pages/tasks/nest'
import { SortableTasks } from '@/pages/tasks/SortableTasks'
import { TaskAddRow } from '@/pages/tasks/TaskAddRow'
import { isEnter } from '@/lib/keys'
import { isAfterDeadline } from './phases'

/** An unset one is only there for the pointer and the keyboard. */
const UNSET =
  'text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'

/**
 * "14h 45m of 40h  ends Jan 6": the hours planned in a phase, its budget and
 * its end, the last two as text until hovered; saved as they change. An end
 * after the project's deadline says so.
 */
function PhaseControls({
  module,
  planned,
  deadline,
}: {
  module: Module
  planned: number // minutes
  deadline: string | null
}) {
  const { t } = useTranslation()
  const today = useToday()
  const setPhase = useSetModulePhase()
  const saved =
    module.budgetMinutes === null ? '' : formatMinutes(module.budgetMinutes)
  const save = (endDate: string | null, typed: string): Promise<boolean> =>
    setPhase
      .mutateAsync({ id: module.id, endDate, budget: typed.trim() || null })
      .then(
        () => true,
        error => {
          tellFailed(error, () => void save(endDate, typed))
          return false
        }
      )
  const budget = useDraft(
    saved,
    text => save(module.endDate, text),
    checkMinutes
  )

  const hasBudget = saved !== ''
  const time = (planned > 0 || hasBudget) && (
    <span className="whitespace-nowrap">
      {hasBudget
        ? t('projects.plannedOf', { minutes: formatMinutes(planned) })
        : formatMinutes(planned)}
    </span>
  )
  const isLate = isAfterDeadline(module.endDate, deadline)

  return (
    <div className="ms-auto flex shrink-0 items-baseline text-xs text-muted-foreground tabular-nums">
      {hasBudget && time}
      <FieldInput
        field={budget}
        isMinutes
        placeholder={t('projects.phaseBudgetPlaceholder')}
        aria-label={t('projects.phaseBudget')}
        {...tip(t('projects.phaseBudgetHint'))}
        className={cn(
          // As wide as what is in it, so the line reads as one sentence.
          'field-sizing-content h-7 w-auto min-w-0 rounded-md border border-transparent bg-transparent px-1 text-end text-xs shadow-none hover:bg-accent focus:bg-background md:text-xs',
          hasBudget ? '-me-[calc(0.25rem+1px)]' : UNSET
        )}
        size={Math.max(budget.value.length, 3)} // where the above is unknown
        boxClassName="w-auto items-end"
        noteClassName="px-1 whitespace-nowrap"
      />
      {!hasBudget && time}
      <DatePicker
        value={module.endDate ? parseDate(module.endDate) : undefined}
        onChange={d => void save(d ? formatDate(d) : null, saved)}
      >
        <Button
          variant="ghost"
          title={module.endDate ? fullDate(module.endDate) : undefined}
          className={cn(
            QUIET_CONTROL,
            // The columns of a task row: a gap, the date, a gap, the star.
            'ms-1 -me-2 h-7 min-w-26 justify-end text-xs text-muted-foreground tabular-nums',
            isLate && 'text-soon',
            !module.endDate && UNSET
          )}
        >
          {module.endDate
            ? [
                phaseEnd(t, module.endDate, today),
                isLate && t('projects.afterDeadline'),
              ]
                .filter(Boolean)
                .join(', ')
            : t('projects.phaseNoEnd')}
        </Button>
      </DatePicker>
    </div>
  )
}

interface Props {
  projectId: number
  module: Module | null // null = tasks without a module
  tasks: Task[]
  deadline: string | null // the project's
}

export function ModuleSection({ projectId, module, tasks, deadline }: Props) {
  const { t } = useTranslation()
  const renameModule = useRenameModule()
  const deleteModule = useDeleteModule()
  const offerUndo = useDeleteAndOfferUndo()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(module?.name ?? '')

  const total = nest(tasks).reduce((sum, g) => sum + groupMinutes(g), 0)

  const finishRename = () => {
    setRenaming(false)
    if (module && name.trim() !== '' && name !== module.name) {
      renameModule.mutate({ id: module.id, name })
    }
  }

  return (
    <section className="group/phase flex flex-col">
      <div
        data-glide={`module ${module?.id}`}
        className="group flex items-baseline gap-2"
      >
        {renaming ? (
          <input
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            onBlur={finishRename}
            onKeyDown={e => isEnter(e) && finishRename()}
            className="type-section -ms-1 rounded-sm bg-muted px-1 outline-none"
          />
        ) : (
          <h2
            className="type-section"
            onDoubleClick={() => module && setRenaming(true)}
          >
            {module ? module.name : t('projects.ungrouped')}
          </h2>
        )}
        {module ? (
          <PhaseControls module={module} planned={total} deadline={deadline} />
        ) : (
          total > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatMinutes(total)}
            </span>
          )
        )}
        {module && (
          <IconButton
            label={t('projects.deleteModule')}
            className="ms-1 flex w-4 shrink-0 justify-end self-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() =>
              offerUndo(module.name, deleteModule.mutateAsync(module.id))
            }
          >
            <Trash2Icon className="size-3.5 text-muted-foreground" />
          </IconButton>
        )}
      </div>

      <SortableTasks tasks={tasks} view="Tasks" />

      {/* Its place is kept, so nothing moves when it shows. */}
      <div
        className={cn(
          tasks.length > 0 &&
            'opacity-0 transition-opacity duration-100 group-focus-within/phase:opacity-100 group-hover/phase:opacity-100 has-[input:not(:placeholder-shown)]:opacity-100'
        )}
      >
        <TaskAddRow
          projectId={projectId}
          moduleId={module?.id ?? null}
          estimateField
        />
      </div>
    </section>
  )
}
