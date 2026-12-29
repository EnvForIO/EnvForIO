import { useIdeas } from '@/api/ideas'
import { useSubmissions } from '@/api/submissions'
import type { Project } from '@/lib/tauri-bindings'
import { NO_FILTER } from '@/pages/ideas/status'
import { isSentFor } from './turn'

/** Whether a paper was sent for the project's deadline, which is not late
 *  then: one of the project, or of its idea and of no other project. */
export function useIsSent({ id, deadline }: Project): boolean {
  const { data: all = [] } = useSubmissions()
  const { data: ideas = [] } = useIdeas(NO_FILTER)
  if (deadline === null) return false
  const isIts = (ideaId: number | undefined) =>
    ideas.some(idea => idea.id === ideaId && idea.projectId === id)
  return all.some(
    s =>
      isSentFor(s, deadline) &&
      (s.projectId === null ? isIts(s.idea?.id) : s.projectId === id)
  )
}
