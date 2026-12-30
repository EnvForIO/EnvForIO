/**
 * How a task's details come, change and go. The pane slides in once; for the
 * next task it stands still, and that task's content comes from where its row
 * is in the list. With a change of page the pane is simply there, or not.
 */
import { useLayoutEffect, useRef } from 'react'
import { isPageNew, pageOf, shownPage } from '@/hooks/use-page-motion'
import { arrive, slideIn, slideOut } from '@/lib/motion'
import { useUIStore } from '@/store/ui-store'
import { rowOf } from './row-focus'

function isAbove(id: number, other: number): boolean {
  const [row, from] = [rowOf(id), rowOf(other)]
  if (!row || !from) return false
  const follows = Node.DOCUMENT_POSITION_FOLLOWING
  return (row.compareDocumentPosition(from) & follows) !== 0
}

/** Put the ref on the pane. `taskId`: the task whose details are in it. */
export function useDetailsMotion(taskId: number | undefined) {
  const pane = useRef<HTMLElement>(null)
  const last = useRef(taskId)

  useLayoutEffect(() => {
    const element = pane.current
    if (!element) return
    if (!isPageNew()) slideIn(element)
    return () => {
      if (pageOf(useUIStore.getState()) === shownPage()) slideOut(element)
    }
  }, [])

  useLayoutEffect(() => {
    const was = last.current
    if (taskId === undefined || taskId === was) return
    last.current = taskId
    if (was === undefined || !pane.current) return
    arrive(pane.current.children, isAbove(taskId, was) ? 'above' : 'below')
  }, [taskId])

  return pane
}
