/**
 * The middle pane for a project: dates and progress at the top, a
 * conference project's round, then either the list (each module or phase
 * with its tasks, the ungrouped tasks and an "add module" box) or the
 * board (To do / Doing / Done).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DownloadIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import {
  useAddModule,
  useModules,
  useProjectTasks,
  useProjects,
} from '@/api/projects'
import { AddRow } from '@/components/AddRow'
import { Button } from '@/components/ui/button'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Segmented } from '@/components/ui/segmented'
import { formatMinutes } from '@/lib/duration'
import type { Project } from '@/lib/tauri-bindings'
import { useTodayLine } from '@/api/plans'
import { cn } from '@/lib/utils'
import { DAY_MINUTES } from '@/pages/plans/limit'
import { useUIStore } from '@/store/ui-store'
import { dateLabel } from '@/pages/tasks/dates'
import { ModuleSection } from './ModuleSection'
import { ProjectBoard } from './ProjectBoard'
import { ProjectHealthBadge } from '@/pages/plans/ProjectHealthBadge'
import { DeleteProjectDialog } from './DeleteProjectDialog'
import { ProjectDialog } from './ProjectDialog'
import { RoundBanner } from './RoundBanner'
import { ExportDialog } from '@/pages/export/ExportDialog'

export function ProjectPage({ projectId }: { projectId: number }) {
  const project = useProjects().data?.find(p => p.id === projectId)
  if (!project) return null
  return <ProjectView key={project.id} project={project} />
}

function ProjectView({ project }: { project: Project }) {
  const { t } = useTranslation()
  const { data: modules = [] } = useModules(project.id)
  const { data: tasks = [] } = useProjectTasks(project.id)
  const addModule = useAddModule()
  const view = useUIStore(state => state.projectView)
  const setView = useUIStore(state => state.setProjectView)
  const [editing, setEditing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [moduleName, setModuleName] = useState('')

  const ungrouped = tasks.filter(task => task.moduleId === null)
  const line = useTodayLine().data
  const todayLine = line?.projects.find(p => p.projectId === project.id)
  // Red when this project alone asks more than today holds.
  const todayTooMuch =
    todayLine !== undefined &&
    todayLine.minutes > (line?.capacity ?? DAY_MINUTES)
  const dates = [
    project.startDate &&
      t('projects.starts', { date: dateLabel(project.startDate) }),
    project.deadline &&
      t('projects.due', { date: dateLabel(project.deadline) }),
    project.planDate &&
      project.bufferDays > 0 &&
      t('projects.planTo', {
        date: dateLabel(project.planDate),
        days: project.bufferDays,
      }),
  ].filter(Boolean)

  return (
    <div className="flex h-full flex-col gap-4 px-8 pt-6">
      <header className="relative flex items-start gap-2">
        {/* In the margin, so the name starts where every page's title does. */}
        <span
          className="absolute -start-5 top-[11px] size-3 rounded-full"
          style={{ background: project.color }}
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-tight break-words">
            {project.name}
          </h1>
          <p className="text-sm text-muted-foreground">{dates.join(', ')}</p>
          <p className="text-sm text-muted-foreground">
            {t('projects.progress', {
              done: project.doneCount,
              total: project.taskCount,
              doneTime: formatMinutes(project.doneEstimateMinutes),
              totalTime: formatMinutes(project.estimateMinutes),
            })}
          </p>
          {todayLine && (
            <p
              className={cn(
                'text-sm font-medium',
                todayTooMuch ? 'text-destructive' : 'text-primary'
              )}
            >
              {t('plans.projectToday', {
                minutes: formatMinutes(todayLine.minutes),
                done: formatMinutes(todayLine.doneMinutes),
              })}
            </p>
          )}
          <ProjectHealthBadge projectId={project.id} />
        </div>
        <Segmented
          value={view}
          options={(['list', 'board'] as const).map(v => ({
            value: v,
            label: t(`projects.${v}View`),
          }))}
          onChange={setView}
          label={t('projects.viewLabel')}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setExporting(true)}
          aria-label={t('export.button')}
        >
          <DownloadIcon className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setEditing(true)}
          aria-label={t('projects.edit')}
        >
          <PencilIcon className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setConfirmDelete(true)}
          aria-label={t('projects.delete')}
        >
          <Trash2Icon className="size-4" />
        </Button>
      </header>

      <RoundBanner project={project} />

      {view === 'board' ? (
        <ProjectBoard projectId={project.id} modules={modules} tasks={tasks} />
      ) : (
        <FitScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-4 pe-3 pb-6">
            {modules.map(module => (
              <ModuleSection
                key={module.id}
                projectId={project.id}
                module={module}
                tasks={tasks.filter(task => task.moduleId === module.id)}
              />
            ))}
            <ModuleSection
              projectId={project.id}
              module={null}
              tasks={ungrouped}
            />
            <AddRow
              gutter
              value={moduleName}
              onChange={setModuleName}
              onAdd={() => {
                if (moduleName.trim() === '') return
                addModule.mutate({ projectId: project.id, name: moduleName })
                setModuleName('')
              }}
              placeholder={t('projects.addModule')}
            />
          </div>
        </FitScrollArea>
      )}

      <ExportDialog
        scope={{ kind: 'Project', id: project.id }}
        open={exporting}
        onOpenChange={setExporting}
      />
      <ProjectDialog
        open={editing}
        onOpenChange={setEditing}
        project={project}
      />
      <DeleteProjectDialog
        project={confirmDelete ? project : null}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  )
}
