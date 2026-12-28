/**
 * Picking several rows: Ctrl+click one more, Shift+click all up to here, and
 * the same with Shift+arrows and Ctrl+A. The order is that of the rows on the
 * page, over all its lists; what is folded away is not there to be picked.
 */
import { useEffect } from 'react'
import { only, select } from '@/lib/selection'
import type { Task } from '@/lib/tauri-bindings'
import { usePickedTasks } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import { moveFocus, shownIds } from './row-focus'

/** Call on a page with task lists; `key` is what it lists. */
export function usePickingOn(key: unknown): void {
  const text = JSON.stringify(key)
  useEffect(() => usePickedTasks.getState().clear, [text])
}

/** A row's part in it: whether it is picked, and that its task is known. */
export function usePicked(task: Task) {
  const id = String(task.id)
  const isPicked = usePickedTasks(s => s.selection.ids.includes(id))
  const hasPicked = usePickedTasks(s => s.selection.ids.length > 0)
  useEffect(() => {
    if (isPicked) usePickedTasks.getState().know(task)
  }, [isPicked, task])
  // Ticked, planned or folded away: after the page is as it is then.
  useEffect(() => {
    if (!isPicked) return
    return () =>
      queueMicrotask(() => usePickedTasks.getState().keep(shownIds()))
  }, [isPicked])
  return { isPicked, hasPicked }
}

/** A click on a row. */
export function clickRow(e: React.MouseEvent, id: number): void {
  const { selection, pick } = usePickedTasks.getState()
  const { selectedTaskId, selectTask } = useUIStore.getState()
  const row = String(id)
  if (e.shiftKey) {
    pick(select(selection, shownIds(), row, 'range'))
  } else if (e.ctrlKey || e.metaKey) {
    // The one that a plain click opened before this is meant too.
    const { anchor, ids } = selection
    const isFirst = ids.length === 0 && anchor === String(selectedTaskId)
    const start = isFirst && anchor !== row ? only(anchor) : selection
    pick(select(start, shownIds(), row, 'toggle'))
  } else {
    pick({ ids: [], anchor: row, cursor: row })
    selectTask(id)
  }
}

/** With Shift or Ctrl held a press on a row selects no text, but focuses. */
export function pressRow(e: React.MouseEvent<HTMLElement>): void {
  if (e.button !== 0 || !(e.shiftKey || e.ctrlKey || e.metaKey)) return
  e.preventDefault()
  e.currentTarget.focus()
}

/** The keys that pick, on a focused row. True: this was one. */
export function pickByKey(e: React.KeyboardEvent<HTMLElement>, id: number) {
  const { selection, pick, clear } = usePickedTasks.getState()
  const row = String(id)
  const all = shownIds()
  const isCtrl = e.ctrlKey || e.metaKey
  if (isCtrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
    pick({ ids: all, anchor: row, cursor: row })
    return true
  }
  if (isCtrl || e.altKey) return false
  if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const step = e.key === 'ArrowDown' ? 1 : -1
    const next = all[all.indexOf(row) + step]
    const from = selection.ids.length > 0 ? selection : only(row)
    if (next === undefined) return true
    pick(select(from, all, next, 'range'))
    moveFocus(e.currentTarget, step)
    return true
  }
  if (e.key === 'Escape' && !e.shiftKey && selection.ids.length > 0) {
    clear()
    return true
  }
  return false
}
