/**
 * "Use the new deadline" of a conference project, wherever it is offered.
 * With phases still to come it opens the project's dialog with that deadline,
 * which offers to move them too; without, it is taken at once.
 */
import { useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useModules, useTakeDeadline } from '@/api/projects'
import { useToday } from '@/api/tasks'
import type { Project } from '@/lib/tauri-bindings'
import { ProjectDialog } from './ProjectDialog'
import { movePhases } from './phases'
import { useTellMoved } from './useTellMoved'

export function NewDeadline({
  project,
  deadline,
  children,
}: {
  project: Project
  deadline: string
  /** The button. */
  children: (use: () => void, isPending: boolean) => React.ReactNode
}) {
  const today = useToday()
  const { data: modules } = useModules(project.id)
  const { take, isPending } = useTakeDeadline()
  const tellMoved = useTellMoved()
  const [asks, setAsks] = useState(false)

  const use = () => {
    if (!modules || !today) return
    if (movePhases(modules, project.deadline, deadline, today).length > 0)
      return setAsks(true)
    void take(project, deadline).then(
      change => tellMoved(deadline, 0, change),
      error => toast.error(errorText(error))
    )
  }

  return (
    <>
      {children(use, isPending)}
      {asks && (
        <ProjectDialog
          open
          onOpenChange={setAsks}
          project={project}
          deadline={deadline}
        />
      )}
    </>
  )
}
