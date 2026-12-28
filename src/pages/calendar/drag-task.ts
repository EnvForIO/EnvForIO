/**
 * Starting to drag a task of the calendar. What hangs at the pointer is a
 * card of its own: the task's line has no ground, and its bare text would be
 * lost over the days. The line it came from is pale until the drop.
 */
import type { Task } from '@/lib/tauri-bindings'

export const TASK_DRAG_TYPE = 'application/x-envforio-task'

/** For the classes of what can be dragged. */
export const PALE_WHILE_DRAGGED = 'data-dragged:opacity-40'

export function startTaskDrag(
  e: React.DragEvent<HTMLElement>,
  task: Task
): void {
  const line = e.currentTarget
  e.dataTransfer.setData(TASK_DRAG_TYPE, String(task.id))
  e.dataTransfer.effectAllowed = 'move'

  const { left, top, width, height } = line.getBoundingClientRect()
  const card = line.cloneNode(true) as HTMLElement
  card.classList.add('dragged-task')
  card.style.width = `${width}px`
  card.style.minHeight = `${height}px`
  document.body.append(card)
  e.dataTransfer.setDragImage(card, e.clientX - left, e.clientY - top)
  // The browser takes its picture when this event is over.
  setTimeout(() => {
    card.remove()
    line.dataset.dragged = ''
  })
}

export function endTaskDrag(e: React.DragEvent<HTMLElement>): void {
  delete e.currentTarget.dataset.dragged
}
