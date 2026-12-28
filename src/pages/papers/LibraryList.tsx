/**
 * The Library's list. Only the rows in sight are in the page, so 5,000
 * papers scroll and search as fast as 50; for that every row has the same
 * height. Arrow keys move, Ctrl and Shift select several, Ctrl+A all, Escape
 * none; Enter or a double click opens the paper in Zotero.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { openInZotero } from '@/api/zotero'
import { useScaled } from '@/hooks/use-scaled'
import { LibraryListRow } from './LibraryListRow'
import type { LibraryRow } from './library'
import type { Selection } from './selection'

const SPARE = 6 // rows above and below, for fast scrolling

const openRow = (row: LibraryRow) => {
  if (row.zoteroKey)
    void openInZotero(row.zoteroKey, row.hasPdf ? 'Pdf' : 'Item')
}

export function LibraryList({
  rows,
  selection,
  reveal,
  follow,
  onSelect,
  onSelectAll,
  onClear,
}: {
  rows: LibraryRow[]
  selection: Selection
  reveal: string | null // the row to scroll to at first
  follow: string | null // a row a link opened: scrolled to whenever it changes
  onSelect: (id: string, mode: 'one' | 'toggle' | 'range') => void
  onSelectAll: () => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  const ROW = useScaled(62) // px
  const list = useRef<HTMLDivElement>(null)
  const [first, setFirst] = useState(0)
  const [fits, setFits] = useState(20) // rows, until it is measured
  // Only the first one counts: afterwards the user scrolls.
  const [revealAt] = useState(() => rows.findIndex(row => row.id === reveal))

  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const measure = () => setFits(Math.ceil(element.clientHeight / ROW))
    measure()
    // In the middle, and only when it is not in sight anyway.
    if ((revealAt + 1) * ROW > element.clientHeight)
      element.scrollTop = revealAt * ROW - element.clientHeight / 2
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [revealAt, ROW])

  const followAt = rows.findIndex(row => row.id === follow)
  useLayoutEffect(() => {
    const element = list.current
    if (!element || followAt < 0) return
    const top = followAt * ROW
    const { scrollTop, clientHeight } = element
    if (top < scrollTop || top + ROW > scrollTop + clientHeight)
      element.scrollTop = top - clientHeight / 2
  }, [followAt, ROW])

  const moveTo = (index: number, extend: boolean) => {
    const to = Math.max(0, Math.min(rows.length - 1, index))
    const row = rows[to]
    const element = list.current
    if (!row || !element) return
    onSelect(row.id, extend ? 'range' : 'one')
    const top = to * ROW
    if (top < element.scrollTop) element.scrollTop = top
    if (top + ROW > element.scrollTop + element.clientHeight)
      element.scrollTop = top + ROW - element.clientHeight
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = rows.findIndex(row => row.id === selection.cursor)
    const steps: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      PageDown: at + fits - 1,
      PageUp: at - fits + 1,
      Home: 0,
      End: rows.length - 1,
    }
    const to = steps[e.key]
    if (to !== undefined) moveTo(to, e.shiftKey)
    else if (e.key === 'a' && (e.ctrlKey || e.metaKey)) onSelectAll()
    else if (e.key === 'Escape') onClear()
    else if (e.key === 'Enter' && rows[at]) openRow(rows[at])
    else return
    e.preventDefault()
  }

  const from = Math.max(0, first - SPARE)
  const inSight = rows.slice(from, first + fits + SPARE)
  const selected = new Set(selection.ids)

  return (
    <div
      ref={list}
      id="library-list"
      role="listbox"
      aria-label={t('papers.title')}
      aria-multiselectable
      aria-activedescendant={
        selection.cursor ? `row-${selection.cursor}` : undefined
      }
      tabIndex={0}
      onKeyDown={onKeyDown}
      onScroll={e => setFirst(Math.floor(e.currentTarget.scrollTop / ROW))}
      className="min-h-0 flex-1 overflow-y-auto list-pad outline-none [scrollbar-width:thin]"
    >
      <div className="relative" style={{ height: rows.length * ROW }}>
        {inSight.map((row, i) => (
          <LibraryListRow
            key={row.id}
            row={row}
            selected={selected.has(row.id)}
            onClick={e =>
              onSelect(
                row.id,
                e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'one'
              )
            }
            onOpen={() => openRow(row)}
            position={from + i}
            count={rows.length}
            style={{ top: (from + i) * ROW, height: ROW }}
          />
        ))}
      </div>
    </div>
  )
}
