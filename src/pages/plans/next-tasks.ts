/**
 * The open tasks of the part of a project that decides how it is doing (its
 * `Limit`: a phase, the deadline, or a day), so that a project behind
 * schedule comes with what to do next.
 */
import type { Limit, Module, Task } from '@/lib/tauri-bindings'

const AT_MOST = 3

export interface Next {
  /** Where a new task for this part goes; null = outside the phases. */
  module: Module | null
  /** To take on today, in the project's order; without those in My Day. */
  tasks: Task[]
  /** Nothing is open in it, not even for today. */
  empty: boolean
}

export function nextTasks(
  limit: Limit,
  tasks: Task[],
  modules: Module[],
  today: string
): Next {
  const named = modules.filter(m => m.name === limit.name)
  const phase =
    limit.kind === 'Phase'
      ? (named.find(m => m.endDate === limit.date) ?? named[0] ?? null)
      : null
  const dated = new Set(modules.filter(m => m.endDate).map(m => m.id))
  const belongs = (task: Task): boolean => {
    switch (limit.kind) {
      case 'Phase':
        return task.moduleId === phase?.id
      case 'Deadline': // whatever is in no dated phase
        return task.moduleId === null || !dated.has(task.moduleId)
      case 'Due':
        return task.dueDate === limit.date
      case 'DoOn':
        return task.scheduledDate === limit.date
    }
  }
  // Subtasks are planned with their task.
  const all = tasks.filter(x => x.parentId === null && x.doneAt === null)
  let open = all.filter(belongs)
  if (limit.kind === 'Due' || limit.kind === 'DoOn') {
    // Often a single task: go on with the others of its phase.
    const phases = new Set(open.map(task => task.moduleId))
    const beside = all.filter(x => !belongs(x) && phases.has(x.moduleId))
    open = [...open, ...beside]
  }
  // What is due by now is in My Day already, as what is planned for today.
  const isOnToday = (task: Task) =>
    task.scheduledDate === today ||
    (task.dueDate !== null && task.dueDate <= today)
  return {
    module: phase,
    tasks: open.filter(task => !isOnToday(task)).slice(0, AT_MOST),
    empty: open.length === 0,
  }
}
