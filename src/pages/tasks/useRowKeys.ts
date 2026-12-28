/**
 * A task row's keys: Up and Down move, Left and Right fold its subtasks,
 * Enter opens it, Space ticks, T plans it for today, S stars,
 * Delete deletes, Escape closes the details. Shift+Up and Shift+Down, and
 * Ctrl+A, pick several (`usePicking`); T, S, Space and Delete on a picked row
 * are then for all of them, and Escape first lets go of them. Only while the row
 * itself has the focus, so typing in a field never triggers them.
 */
import type { KeyboardEvent } from 'react'
import { useUIStore } from '@/store/ui-store'
import { isOneOfMany, usePickedTasks } from '@/store/picked-tasks-store'
import type { Task } from '@/lib/tauri-bindings'
import { focusDetails, moveFocus } from './row-focus'
import { pickByKey } from './usePicking'
import type { useTaskActions } from './useTaskActions'

/** As `aria-keyshortcuts` wants them, for screen readers. */
export const ROW_KEYS =
  'Enter Space T S Delete ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Control+A'

/** Those that work on all picked tasks. */
const MANY = [' ', 't', 's', 'Delete']

export function useRowKeys(
  task: Task,
  actions: ReturnType<typeof useTaskActions>,
  fold: { folded: boolean | undefined; toggle: (() => void) | undefined }
) {
  const selectTask = useUIStore(state => state.selectTask)

  const run = (key: string, row: HTMLElement): boolean => {
    const { selection, runKey } = usePickedTasks.getState()
    if (MANY.includes(key) && runKey && isOneOfMany(task.id, selection)) {
      runKey(key)
      return true
    }
    switch (key) {
      case 'ArrowDown':
        moveFocus(row, 1)
        return true
      case 'ArrowUp':
        moveFocus(row, -1)
        return true
      case 'ArrowRight':
        if (fold.folded === true) fold.toggle?.()
        return true
      case 'ArrowLeft':
        if (fold.folded === false) fold.toggle?.()
        return true
      case 'Enter':
        selectTask(task.id)
        focusDetails()
        return true
      case ' ':
        actions.toggleDone()
        return true
      case 't':
        actions.planToday()
        return true
      case 's':
        actions.toggleStar()
        return true
      case 'Delete':
        actions.remove()
        return true
      case 'Escape':
        selectTask(null)
        return true
      default:
        return false
    }
  }

  return (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return // a button inside the row
    if (pickByKey(e, task.id)) return e.preventDefault()
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    // A held key moves on, but does not tick or delete row after row.
    const held = e.repeat && !key.startsWith('Arrow')
    if (held ? key === ' ' : run(key, e.currentTarget)) e.preventDefault()
  }
}
