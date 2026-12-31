/**
 * The middle pane for a project: its header, then either the list (each
 * module or phase with its tasks, the ungrouped tasks and an "add module"
 * box) in a column, or the board (To do / Doing / Done) over the whole width.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useAddModule,
  useModules,
  useProjectTasks,
  useProjects,
} from '@/api/projects'
import { AddRow } from '@/components/AddRow'
import { FitScrollArea } from '@/components/FitScrollArea'
import { useGlide } from '@/hooks/use-glide'
import type { Project } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { PickedTasksBar } from '@/pages/tasks/PickedTasksBar'
import { usePickingOn } from '@/pages/tasks/usePicking'
import { useHasMany } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import { ModuleSection } from './ModuleSection'
import { ProjectBoard } from './ProjectBoard'
import { ProjectGantt } from './ProjectGantt'
import { ProjectHeader } from './ProjectHeader'

export function ProjectPage({ projectId }: { projectId: number }) {
  const { data: projects, isFetching } = useProjects()
  const project = projects?.find(p => p.id === projectId)
  // Undone, or deleted elsewhere: the pane is never left blank.
  const isGone = projects !== undefined && !isFetching && !project
  useEffect(() => {
    if (isGone) useUIStore.getState().selectView('MyDay')
  }, [isGone])
  if (!project) return null
  return <ProjectView key={project.id} project={project} />
}

function ProjectView({ project }: { project: Project }) {
  const { t } = useTranslation()
  const { data: modules = [] } = useModules(project.id)
  const { data: tasks = [] } = useProjectTasks(project.id)
  const addModule = useAddModule()
  const view = useUIStore(state => state.projectView)
  const [moduleName, setModuleName] = useState('')
  const list = useGlide<HTMLDivElement>(view)
  usePickingOn(view)
  const hasBar = useHasMany()

  const ungrouped = tasks.filter(task => task.moduleId === null)

  return (
    <div className="flex h-full flex-col gap-4 pt-(--page-top)">
      <div className="page-col shrink-0">
        <ProjectHeader project={project} />
      </div>

      {view === 'board' ? (
        <FitScrollArea className="min-h-0 flex-1">
          <div className="page-col">
            <ProjectBoard
              projectId={project.id}
              modules={modules}
              tasks={tasks}
            />
          </div>
        </FitScrollArea>
      ) : view === 'gantt' ? (
        <div className="min-h-0 flex-1 px-(--page-pad) pb-4">
          <ProjectGantt project={project} modules={modules} tasks={tasks} />
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <FitScrollArea className="min-h-0 flex-1">
            <div
              ref={list}
              className={cn(
                'page-col task-list flex flex-col gap-4',
                hasBar ? 'pb-20' : 'pb-6'
              )}
            >
              {modules.map(module => (
                <ModuleSection
                  key={module.id}
                  projectId={project.id}
                  module={module}
                  deadline={project.deadline}
                  tasks={tasks.filter(task => task.moduleId === module.id)}
                />
              ))}
              <ModuleSection
                projectId={project.id}
                module={null}
                deadline={project.deadline}
                tasks={ungrouped}
              />
              <AddRow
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
          <PickedTasksBar />
        </div>
      )}
    </div>
  )
}
