/** The open projects that are behind or overdue, with why. */
import { useProjectHealth } from '@/api/plans'
import { useProjects } from '@/api/projects'

export function useBehind() {
  const { data: projects = [] } = useProjects()
  const { data: health = [] } = useProjectHealth()
  return projects.flatMap(project => {
    const its = health.find(h => h.projectId === project.id)
    const isLate = its?.health === 'Behind' || its?.health === 'Overdue'
    return its && isLate && !project.isArchived ? [{ project, its }] : []
  })
}
