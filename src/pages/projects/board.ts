/**
 * Which of a project's tasks a column of its board shows, and in what order.
 */
import type { Module, Task, TaskStage } from '@/lib/tauri-bindings'

const stageOf = (task: Task): TaskStage =>
  task.doneAt !== null ? 'Done' : task.startedAt !== null ? 'Doing' : 'Todo'

/** Open columns have the order of the list: phase by phase, then what is in
 * none. Done shows the latest finished first. Subtasks are counted on their
 * parent's card, not shown as cards. */
export function inColumn(
  tasks: Task[],
  modules: Pick<Module, 'id'>[],
  stage: TaskStage
): Task[] {
  const here = [...modules.map(m => m.id), null].flatMap(id =>
    tasks.filter(
      task =>
        task.moduleId === id &&
        task.parentId === null &&
        stageOf(task) === stage
    )
  )
  return stage === 'Done'
    ? here.sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))
    : here
}
