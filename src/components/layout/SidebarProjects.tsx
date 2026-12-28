/**
 * The sidebar's Projects section: one entry per open project with its count
 * of open tasks, and a + button for a new project. Right-click a project to
 * open, edit or delete it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpenIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useProjects } from '@/api/projects'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import type { Project } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { navCountClass, navItemClass } from './nav-item'
import { DeleteProjectDialog } from '@/pages/projects/DeleteProjectDialog'
import { ProjectDialog } from '@/pages/projects/ProjectDialog'
import { useUIStore } from '@/store/ui-store'
import { IconButton } from '@/components/IconButton'

export function SidebarProjects() {
  const { t } = useTranslation()
  const { data: projects = [] } = useProjects()
  const selectedProjectId = useUIStore(state => state.selectedProjectId)
  const selectProject = useUIStore(state => state.selectProject)
  const isOpen = useUIStore(state => state.leftSidebarVisible)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)

  return (
    <div className="nav-group nav-projects">
      <div className="nav-heading">
        {t('projects.title')}
        <IconButton
          label={t('projects.new')}
          onClick={() => setCreating(true)}
          className="rounded p-0.5 focus-visible:-outline-offset-2! hover:bg-accent hover:text-foreground"
        >
          <PlusIcon className="size-4" />
        </IconButton>
      </div>
      {projects
        .filter(p => !p.isArchived)
        .map(project => (
          // Not modal: its items open dialogs, which a modal menu would
          // leave the page unclickable behind.
          <ContextMenu key={project.id} modal={false}>
            <ContextMenuTrigger asChild>
              <button
                type="button"
                onClick={() => selectProject(project.id)}
                className={navItemClass(selectedProjectId === project.id)}
                aria-label={isOpen ? undefined : project.name}
                {...tip(isOpen ? undefined : project.name)}
              >
                <span
                  className="nav-dot"
                  style={{ background: project.color }}
                />
                <span className="nav-label">{project.name}</span>
                {project.taskCount > project.doneCount && (
                  <span className={navCountClass()}>
                    {project.taskCount - project.doneCount}
                  </span>
                )}
              </button>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => selectProject(project.id)}>
                <FolderOpenIcon />
                {t('projects.open')}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setEditing(project)}>
                <PencilIcon />
                {t('projects.edit')}
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                variant="destructive"
                onSelect={() => setDeleting(project)}
              >
                <Trash2Icon />
                {t('projects.delete')}
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        ))}
      <ProjectDialog open={creating} onOpenChange={setCreating} />
      {editing && (
        <ProjectDialog
          open
          onOpenChange={open => !open && setEditing(null)}
          project={editing}
        />
      )}
      <DeleteProjectDialog
        project={deleting}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
