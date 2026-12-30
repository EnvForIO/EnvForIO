/**
 * What a change of page looks like: the blocks change at once, and what is in
 * them comes a few px from where the page lies in the sidebar, or from the
 * side its tab is on. Clicks, Back, links and search all go through here, as
 * it watches the page that is open and not the way to it.
 *
 * It runs after the page is in the document and before it is painted, so a
 * page shows no later than without it.
 */
import { useLayoutEffect } from 'react'
import { arrive, type Side } from '@/lib/motion'
import { RESEARCH_TABS } from '@/pages/research/tabs'
import { useUIStore } from '@/store/ui-store'

type UI = ReturnType<typeof useUIStore.getState>

/** The page that is open, a list or a project too. */
export const pageOf = (ui: UI): string =>
  ui.page ??
  (ui.selectedProjectId === null
    ? ui.selectedView
    : `project:${ui.selectedProjectId}`)

export interface Spot {
  page: string
  row: number // in the sidebar, from its top
}

// Pictures that move by themselves.
const MAPS = ['paperMap', 'noteGraph']
// The Monitor's tiles are live, so only its title row moves.
const CONTENT =
  '.app-page .pane > :not(style, [data-still]), .app-page .monitor .page-head'
const LATE = 160 // ms; what arrives later has missed the change

/** Where `now` comes from; null when it does not move. */
export function sideOf(was: Spot, now: Spot): Side | null {
  if (was.page === now.page || MAPS.includes(now.page)) return null
  if (was.row !== now.row) return now.row > was.row ? 'below' : 'above'
  const tab = (spot: Spot) => RESEARCH_TABS.findIndex(id => id === spot.page)
  // From a map back to the page it belongs to.
  if (tab(was) < 0 || tab(now) < 0) return 'above'
  return tab(now) > tab(was) ? 'end' : 'start'
}

/** The sidebar itself knows its order, also that of the projects. */
function rowOfPage(): number {
  const rows = [...document.querySelectorAll('.app-sidebar .nav-item')]
  const at = rows.findIndex(row => row.classList.contains('nav-item-on'))
  return at < 0 ? rows.length : at // an archived project is not in it
}

let shown: Spot | null = null
let isNew = false

/** The page before this change, while a change is being drawn. */
export const shownPage = (): string | undefined => shown?.page
/** Whether the page itself has just changed, and not only what is on it. */
export const isPageNew = (): boolean => isNew

/** Draws the change to `page`; returns what ends the waiting for it.
 *  NOTE: not inside the hook. The React Compiler takes a module's variable for
 *  a constant there and read `shown` after it was set. */
function change(page: string): (() => void) | undefined {
  const was = shown
  const now = { page, row: rowOfPage() }
  shown = now
  if (was?.page === page) return
  isNew = true
  queueMicrotask(() => (isNew = false)) // after the other layout effects
  const side = was && sideOf(was, now)
  if (!side) return

  const start = () => {
    const content = document.querySelectorAll(CONTENT)
    arrive(content, side)
    return content.length > 0
  }
  if (start()) return
  // Opened for the first time, a page may wait a moment for its data.
  const waiting = new MutationObserver(() => start() && waiting.disconnect())
  const root = document.querySelector('.app-page')
  if (root) waiting.observe(root, { childList: true, subtree: true })
  const giveUp = setTimeout(() => waiting.disconnect(), LATE)
  return () => {
    clearTimeout(giveUp)
    waiting.disconnect()
  }
}

export function usePageMotion(): void {
  const page = useUIStore(pageOf)
  useLayoutEffect(() => change(page), [page])
}
