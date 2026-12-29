/**
 * Everything in the graph as a list, so that all of it can be found, read and
 * opened without the picture. Up and Down pick, Enter opens, Escape picks
 * nothing. Only the rows in sight are in the page: there can be thousands.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useScaled } from '@/hooks/use-scaled'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { useGraphStore, usePointed } from './graph-store'
import { KindDot } from './KindDot'
import { linksOf, type Thing } from './model'
import type { Row } from './rows'

export const LIST_ID = 'note-graph-list'
const SPARE = 10 // rows above and below, for fast scrolling

const idOf = (row: Row | undefined) =>
  row && 'thing' in row ? row.thing.id : null

export function GraphList({
  rows,
  onOpen,
}: {
  rows: Row[]
  onOpen: (thing: Thing) => void
}) {
  const { t } = useTranslation()
  const picked = useGraphStore(state => state.picked)
  const pointed = usePointed(state => state.id)
  const onPick = (id: string | null) => useGraphStore.setState({ picked: id })
  const onPoint = (id: string | null) => usePointed.setState({ id })
  const height = useScaled(34)
  const list = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 1200 })
  const at = rows.findIndex(row => picked !== null && idOf(row) === picked)

  useEffect(() => {
    const element = list.current
    if (!element) return
    const observer = new ResizeObserver(() =>
      setView({ top: element.scrollTop, height: element.clientHeight })
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // What is picked, here or on the picture, is in sight.
  useEffect(() => {
    const element = list.current
    if (!element || at < 0) return
    const [top, bottom] = [at * height, (at + 1) * height]
    if (top < element.scrollTop) element.scrollTop = top
    else if (bottom > element.scrollTop + element.clientHeight)
      element.scrollTop = bottom - element.clientHeight
  }, [at, height])

  const inSight = Math.floor(view.height / height)
  /** The next thing from `index` on, over the names of groups. */
  const pickFrom = (index: number, step: 1 | -1) => {
    let i = Math.max(0, Math.min(index, rows.length - 1))
    if (idOf(rows[i]) === null) i += rows[i + step] ? step : -step
    const id = idOf(rows[i])
    if (id !== null) onPick(id)
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const row = rows[at]
    const keys: Record<string, () => void> = {
      ArrowDown: () => pickFrom(at + 1, 1),
      ArrowUp: () => pickFrom(at - 1, -1),
      PageDown: () => pickFrom(at + inSight - 1, 1),
      PageUp: () => pickFrom(at - inSight + 1, -1),
      Home: () => pickFrom(0, 1),
      End: () => pickFrom(rows.length - 1, -1),
      Escape: () => onPick(null),
      Enter: () => row && 'thing' in row && onOpen(row.thing),
    }
    const key = keys[e.key]
    if (!key) return
    e.preventDefault()
    key()
  }

  const first = Math.max(0, Math.floor(view.top / height) - SPARE)
  const drawn = rows.slice(first, first + inSight + 2 * SPARE)
  return (
    <div
      ref={list}
      id={LIST_ID}
      role="listbox"
      aria-label={t('noteGraph.list')}
      aria-activedescendant={at >= 0 ? `graph-row-${at}` : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onScroll={e => {
        const { scrollTop, clientHeight } = e.currentTarget
        setView({ top: scrollTop, height: clientHeight })
      }}
      onPointerLeave={() => onPoint(null)}
      className="group/list min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin] list-pad pb-6 focus-visible:-outline-offset-2!"
    >
      <div
        role="presentation"
        className="relative"
        style={{ height: rows.length * height }}
      >
        {drawn.map((row, i) => {
          const style = { top: (first + i) * height, height: height - 2 }
          if ('group' in row)
            return (
              <p
                key={row.group}
                role="presentation"
                style={style}
                className="absolute inset-x-0 flex items-end px-2 pb-1 text-xs font-semibold text-muted-foreground"
              >
                {t(`noteGraph.group.${row.group}`)}
              </p>
            )
          const { thing, where } = row
          const isPicked = thing.id === picked
          return (
            <div
              key={thing.id}
              id={`graph-row-${first + i}`}
              role="option"
              aria-selected={isPicked}
              aria-setsize={rows.length}
              aria-posinset={first + i + 1}
              style={style}
              {...tip(
                thing.target.type === 'Note' ? thing.target.path : undefined
              )}
              onClick={() => onPick(thing.id)}
              onDoubleClick={() => onOpen(thing)}
              onPointerEnter={() => onPoint(thing.id)}
              className={cn(
                'absolute inset-x-0 flex items-center gap-2.5 rounded-md px-2 text-ui select-none hover:bg-accent',
                thing.id === pointed && 'bg-accent',
                isPicked &&
                  'bg-selected font-medium text-selected-text outline-ring group-focus-visible/list:outline-2 group-focus-visible/list:-outline-offset-2 hover:bg-selected'
              )}
            >
              <KindDot kind={thing.kind} />
              <span className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="truncate">{thing.name}</span>
                {where && (
                  <span className="shrink-[3] truncate text-xs text-muted-foreground">
                    {where}
                  </span>
                )}
              </span>
              <span className="sr-only">
                {t(`noteGraph.one.${thing.kind}`)}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {linksOf(thing) || ''}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
