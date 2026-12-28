/**
 * The Library's list. Only the rows in sight are in the page, so 5,000
 * papers scroll and search as fast as 50; where each one starts is worked out
 * in `row-tops.ts`. Arrow keys move, Ctrl and Shift select several, Ctrl+A all, Escape
 * none; Enter or a double click opens the paper in Zotero. Letters go to
 * `onLetter`.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { openInZotero } from '@/api/zotero'
import { useLibraryStore } from '@/store/library-store'
import { LibraryListRow } from './LibraryListRow'
import type { LibraryRow } from './library'
import type { Selection } from '@/lib/selection'
import { rowAt, useRowTops } from './row-tops'
import { LIST_ID } from './use-paper-keys'

const SPARE = 6 // rows above and below, for fast scrolling

const openRow = (row: LibraryRow) => {
  if (row.zoteroKey)
    void openInZotero(row.zoteroKey, row.hasPdf ? 'Pdf' : 'Item')
}

export function LibraryList({
  name,
  rows,
  selection,
  reveal,
  follow,
  onSelect,
  onSelectAll,
  onClear,
  onLetter,
}: {
  name: string // which list it is, to scroll it where it was
  rows: LibraryRow[]
  selection: Selection
  reveal: string | null // the row to scroll to at first
  follow: string | null // a row a link opened: scrolled to whenever it changes
  onSelect: (id: string, mode: 'one' | 'toggle' | 'range') => void
  onSelectAll: () => void
  onClear: () => void
  /** False when the letter means nothing. */
  onLetter: (letter: string) => boolean
}) {
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  // px; no `room` for titles until it is measured
  const [size, setSize] = useState({ height: 1000, room: -1 })
  const starts = useRowTops(rows, size.room)
  const startOf = (index: number) => starts[index] ?? 0
  // Only the first one counts: afterwards the user scrolls.
  const [revealAt] = useState(() => rows.findIndex(row => row.id === reveal))

  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const measure = () => {
      const { paddingInlineStart: inset } = getComputedStyle(element)
      // A row has the list's inset once more and half of it on both sides.
      const room = element.clientWidth - 5 * parseFloat(inset || '0')
      setSize({ height: element.clientHeight, room })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Once, when the heights are known: to where it was scrolled, or to the
  // row to reveal, in the middle and only if it is not in sight anyway.
  const placed = useRef(false)
  useLayoutEffect(() => {
    const element = list.current
    if (!element || placed.current || size.room < 0) return
    placed.current = true
    const { scrolled } = useLibraryStore.getState()
    if (scrolled.list === name) element.scrollTop = scrolled.top
    else if ((starts[revealAt + 1] ?? 0) > element.clientHeight)
      element.scrollTop = (starts[revealAt] ?? 0) - element.clientHeight / 2
  }, [name, revealAt, size.room, starts])

  const followAt = rows.findIndex(row => row.id === follow)
  const followed = useRef(-1) // only another row moves the list, not new heights
  useLayoutEffect(() => {
    const element = list.current
    if (!element || size.room < 0 || followed.current === followAt) return
    followed.current = followAt
    if (followAt < 0) return
    const { scrollTop, clientHeight } = element
    const from = starts[followAt] ?? 0
    const to = starts[followAt + 1] ?? 0
    if (from < scrollTop || to > scrollTop + clientHeight)
      element.scrollTop = from - clientHeight / 2
  }, [followAt, size.room, starts])

  const moveTo = (index: number, extend: boolean) => {
    const to = Math.max(0, Math.min(rows.length - 1, index))
    const row = rows[to]
    const element = list.current
    if (!row || !element) return
    onSelect(row.id, extend ? 'range' : 'one')
    if (startOf(to) < element.scrollTop) element.scrollTop = startOf(to)
    if (startOf(to + 1) > element.scrollTop + element.clientHeight)
      element.scrollTop = startOf(to + 1) - element.clientHeight
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = rows.findIndex(row => row.id === selection.cursor)
    const steps: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      PageDown: rowAt(starts, startOf(at) + size.height) - 1,
      PageUp: rowAt(starts, startOf(at) - size.height) + 1,
      Home: 0,
      End: rows.length - 1,
    }
    const to = steps[e.key]
    if (to !== undefined) moveTo(to, e.shiftKey)
    else if (e.key === 'a' && (e.ctrlKey || e.metaKey)) onSelectAll()
    else if (e.key === 'Escape') onClear()
    else if (e.key === 'Enter' && rows[at]) openRow(rows[at])
    else if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    else if (!onLetter(e.key.toLowerCase())) return
    e.preventDefault()
  }

  const from = Math.max(0, rowAt(starts, top) - SPARE)
  const inSight = rows.slice(from, rowAt(starts, top + size.height) + 1 + SPARE)
  const selected = new Set(selection.ids)

  return (
    <div
      ref={list}
      id={LIST_ID}
      role="listbox"
      aria-label={t('papers.title')}
      aria-multiselectable
      aria-activedescendant={
        rows.some(row => row.id === selection.cursor)
          ? `row-${selection.cursor}`
          : undefined
      }
      tabIndex={0}
      onKeyDown={onKeyDown}
      onScroll={e => {
        const { scrollTop } = e.currentTarget
        setTop(scrollTop)
        useLibraryStore.setState({
          scrolled: { list: name, top: scrollTop },
          reveal: null,
        })
      }}
      // The row in use wears the focus ring; without one it goes inside the
      // list, as around it the pane would cut it off.
      className="group/papers min-h-0 flex-1 overflow-y-auto list-pad focus-visible:-outline-offset-2! [scrollbar-width:thin]"
    >
      <div className="relative" style={{ height: startOf(rows.length) }}>
        {inSight.map((row, i) => (
          <LibraryListRow
            key={row.id}
            row={row}
            selected={selected.has(row.id)}
            isCursor={row.id === selection.cursor}
            onClick={e =>
              onSelect(
                row.id,
                e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'one'
              )
            }
            onOpen={() => openRow(row)}
            position={from + i}
            count={rows.length}
            style={{
              top: startOf(from + i),
              height: startOf(from + i + 1) - startOf(from + i),
            }}
          />
        ))}
      </div>
    </div>
  )
}
