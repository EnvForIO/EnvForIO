/**
 * One palette command per project, found by its name. Unlike the other
 * commands these change while the app runs, so the palette registers them
 * from the project list. Archived projects are left out, as in the sidebar.
 */
import { FolderIcon } from 'lucide-react'
import type { Project } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import type { AppCommand } from './types'

export const projectCommands = (projects: Project[]): AppCommand[] =>
  projects
    .filter(project => !project.isArchived)
    .map(project => ({
      id: `open-project-${project.id}`,
      labelKey: 'commands.openProject.label',
      labelValues: { name: project.name },
      descriptionKey: 'commands.openProject.description',
      icon: FolderIcon,
      group: 'projects',
      execute: () => useUIStore.getState().selectProject(project.id),
    }))
