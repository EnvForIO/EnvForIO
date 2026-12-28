/**
 * The left column of the Library: all papers, those only in EnvForIO, those
 * with a reading status, then My Library and each group with its collections
 * as a tree. The numbers of libraries and collections are Zotero's.
 */
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon, CircleAlertIcon } from 'lucide-react'
import type { ZoteroCollection, ZoteroLibrary } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import {
  libraryKey,
  useLibraryStore,
  type LibraryView,
} from '@/store/library-store'
import { READING_COLOR, READING_STATUSES, syncedAt } from './format'
import { collectionLines, inView, type LibraryRow } from './library'

function Line({
  label,
  count,
  active,
  onClick,
  color,
  strong = false,
  note,
  indent = 0,
  children,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
  color?: string
  strong?: boolean // a library, above its collections
  note?: string // that something is not up to date
  indent?: number // px
  children?: React.ReactNode // the arrow of a collection
}) {
  return (
    <li
      className={cn(
        'flex h-8 items-center rounded-md pe-2 text-ui hover:bg-accent',
        active && 'bg-selected hover:bg-selected'
      )}
      style={{ paddingInlineStart: indent }}
    >
      {children}
      <button
        type="button"
        onClick={onClick}
        aria-current={active}
        className={cn(
          'flex h-full min-w-0 flex-1 items-center gap-2 text-start',
          !children && 'ps-2'
        )}
      >
        {color && (
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ background: color }}
          />
        )}
        <span
          className={cn('min-w-0 flex-1 truncate', strong && 'font-medium')}
        >
          {label}
        </span>
        {note && (
          <span
            role="img"
            aria-label={note}
            {...tip(note)}
            className="shrink-0"
          >
            <CircleAlertIcon className="size-3.5 text-muted-foreground" />
          </span>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      </button>
    </li>
  )
}

function Arrow({ name, id }: { name: string; id: string }) {
  const { t } = useTranslation()
  const isOpen = useLibraryStore(state => state.expanded.includes(id))
  const toggle = useLibraryStore(state => state.toggleExpanded)
  return (
    <button
      type="button"
      aria-label={t('library.toggle', { name })}
      aria-expanded={isOpen}
      onClick={() => toggle(id)}
      className="flex h-full w-5 shrink-0 items-center justify-center text-muted-foreground"
    >
      <ChevronRightIcon className={cn('size-3.5', isOpen && 'rotate-90')} />
    </button>
  )
}

const NoArrow = () => <span className="w-5 shrink-0" />

export function LibraryViews({
  rows,
  libraries,
  collections,
  view,
  onView,
}: {
  rows: LibraryRow[]
  libraries: ZoteroLibrary[]
  collections: ZoteroCollection[]
  view: LibraryView
  onView: (view: LibraryView) => void
}) {
  const { t } = useTranslation()
  const expanded = useLibraryStore(state => state.expanded)
  const count = (of: LibraryView) => inView(rows, of, new Set()).length
  const own = count({ kind: 'own' })
  const withStatus = rows.some(row => row.paper?.status)

  return (
    <nav aria-label={t('library.views')} className="flex flex-col gap-3 pb-6">
      <ul>
        <Line
          label={t('library.all')}
          count={count({ kind: 'all' })}
          active={view.kind === 'all'}
          onClick={() => onView({ kind: 'all' })}
        />
        {(own > 0 || view.kind === 'own') && (
          <Line
            label={t('library.own')}
            count={own}
            active={view.kind === 'own'}
            onClick={() => onView({ kind: 'own' })}
          />
        )}
        {withStatus &&
          READING_STATUSES.map(status => (
            <Line
              key={status}
              label={t(`papers.status.${status}`)}
              count={count({ kind: 'status', status })}
              color={READING_COLOR[status]}
              active={view.kind === 'status' && view.status === status}
              onClick={() => onView({ kind: 'status', status })}
            />
          ))}
      </ul>
      {libraries.map(({ id, name, itemCount, isBehind, readAt }) => {
        const own = collections.filter(c => c.library === id)
        const label = name || t('library.mine')
        const isOpen = expanded.includes(libraryKey(id))
        return (
          <ul key={id}>
            <Line
              label={label}
              strong
              note={
                isBehind
                  ? readAt
                    ? t('library.behind', { at: syncedAt(readAt) })
                    : t('library.neverRead')
                  : undefined
              }
              count={itemCount}
              active={view.kind === 'library' && view.id === id}
              onClick={() => onView({ kind: 'library', id })}
            >
              {own.length > 0 ? (
                <Arrow name={label} id={libraryKey(id)} />
              ) : (
                <NoArrow />
              )}
            </Line>
            {isOpen &&
              collectionLines(own, expanded).map(line => {
                const { key, name, itemCount } = line.collection
                return (
                  <Line
                    key={key}
                    label={name}
                    count={itemCount}
                    indent={(line.depth + 1) * 12}
                    active={view.kind === 'collection' && view.key === key}
                    onClick={() => onView({ kind: 'collection', key })}
                  >
                    {line.isParent ? (
                      <Arrow name={name} id={key} />
                    ) : (
                      <NoArrow />
                    )}
                  </Line>
                )
              })}
          </ul>
        )
      })}
    </nav>
  )
}
