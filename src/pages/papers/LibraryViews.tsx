/**
 * The left column of the Library: all papers, those only in EnvForIO, those
 * with a reading status, then Zotero's collections as a tree. A collection
 * shows what is in the ones below it too.
 */
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon } from 'lucide-react'
import type { ZoteroCollection } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useLibraryStore, type LibraryView } from '@/store/library-store'
import { READING_COLOR, READING_STATUSES } from './format'
import { collectionLines, type LibraryRow } from './library'

function Line({
  label,
  count,
  active,
  onClick,
  color,
  indent = 0,
  children,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
  color?: string
  indent?: number // px
  children?: React.ReactNode // the arrow of a collection
}) {
  return (
    <li
      className={cn(
        'flex h-7 items-center rounded-md pe-2 text-[13px] hover:bg-foreground/[0.04]',
        active && 'bg-selected hover:bg-selected'
      )}
      style={{ paddingInlineStart: indent }}
    >
      {children}
      <button
        type="button"
        onClick={onClick}
        aria-current={active}
        title={label}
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
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      </button>
    </li>
  )
}

export function LibraryViews({
  rows,
  collections,
  view,
  onView,
}: {
  rows: LibraryRow[]
  collections: ZoteroCollection[]
  view: LibraryView
  onView: (view: LibraryView) => void
}) {
  const { t } = useTranslation()
  const expanded = useLibraryStore(state => state.expanded)
  const toggle = useLibraryStore(state => state.toggleExpanded)
  const count = (test: (row: LibraryRow) => boolean) => rows.filter(test).length
  const own = count(row => row.zoteroKey === null)
  const withStatus = rows.some(row => row.paper !== null)

  return (
    <nav aria-label={t('library.views')} className="flex flex-col gap-4 pb-6">
      <ul>
        <Line
          label={t('library.all')}
          count={rows.length}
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
              count={count(row => row.paper?.status === status)}
              color={READING_COLOR[status]}
              active={view.kind === 'status' && view.status === status}
              onClick={() => onView({ kind: 'status', status })}
            />
          ))}
      </ul>
      {collections.length > 0 && (
        <div>
          <h3 className="px-2 pb-1 text-xs text-muted-foreground">
            {t('library.collections')}
          </h3>
          <ul>
            {collectionLines(collections, expanded).map(line => {
              const { key, name, itemCount } = line.collection
              const isOpen = expanded.includes(key)
              return (
                <Line
                  key={key}
                  label={name}
                  count={itemCount}
                  indent={line.depth * 12}
                  active={view.kind === 'collection' && view.key === key}
                  onClick={() => onView({ kind: 'collection', key })}
                >
                  {line.isParent ? (
                    <button
                      type="button"
                      aria-label={t('library.toggle', { name })}
                      aria-expanded={isOpen}
                      onClick={() => toggle(key)}
                      className="flex h-full w-5 shrink-0 items-center justify-center text-muted-foreground"
                    >
                      <ChevronRightIcon
                        className={cn('size-3.5', isOpen && 'rotate-90')}
                      />
                    </button>
                  ) : (
                    <span className="w-5 shrink-0" />
                  )}
                </Line>
              )
            })}
          </ul>
        </div>
      )}
    </nav>
  )
}
