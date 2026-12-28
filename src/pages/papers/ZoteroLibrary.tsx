/**
 * The Library with Zotero connected: collections (can be folded away), the
 * list, and the selected paper. All of it is the copy of the last sync.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelLeftIcon, SearchIcon, XIcon } from 'lucide-react'
import {
  useZoteroCollections,
  useZoteroItems,
  useZoteroLibraries,
} from '@/api/zotero'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Button } from '@/components/ui/button'
import type { ZoteroStatus } from '@/lib/tauri-bindings'
import { BarSlot } from '@/components/layout/BarSlot'
import { Resizer } from '@/components/layout/Resizer'
import { useWidth } from '@/hooks/use-width'
import { useLibraryStore, type LibraryView } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import { AddPaperRow } from './AddPaperRow'
import { LibraryDetail } from './LibraryDetail'
import { LibraryList } from './LibraryList'
import { LibraryViews } from './LibraryViews'
import { SyncControl } from './SyncControl'
import { SyncMessage } from './SyncMessage'
import { inView, search, type LibraryRow } from './library'
import { NOTHING, only, select, type Selection } from './selection'
import { useLibrary } from './use-library'

/** The row that a link elsewhere in the app opened, if any. */
function linkedRow(rows: LibraryRow[], id: number | null, key: string | null) {
  if (id === null) return rows.find(row => row.zoteroKey === key && key)
  const found = rows.filter(row => row.paperId === id && !row.isCopy)
  // Zotero can hold a paper twice: the one the paper is matched to.
  return found.find(row => row.paper?.zoteroKey === row.zoteroKey) ?? found[0]
}

export function ZoteroLibrary({ status }: { status: ZoteroStatus }) {
  const { t } = useTranslation()
  const linkedId = useUIStore(state => state.focusPaperId)
  const linkedKey = useLibraryStore(state => state.focusItemKey)
  const leaveLinked = useLibraryStore(state => state.leaveLinked)
  const savedView = useLibraryStore(state => state.view)
  const columnOpen = useLibraryStore(state => state.columnOpen)
  const setView = useLibraryStore(state => state.setView)
  const toggleColumn = useLibraryStore(state => state.toggleColumn)
  const viewsWidth = useWidth('collections')
  const papersWidth = useWidth('papers')
  const [typed, setTyped] = useState('')
  const [adding, setAdding] = useState(false)
  const [chosen, setChosen] = useState(NOTHING)
  const { rows, isLoading } = useLibrary()
  const includeBelow = useLibraryStore(state => state.includeBelow)
  const { data: libraries = [] } = useZoteroLibraries()
  const { data: collections = [] } = useZoteroCollections(includeBelow)

  // A linked paper goes before what was chosen here, also when the link is
  // followed while this page is open, and is looked for in the whole library.
  const following = linkedId !== null || linkedKey !== null
  const query = following ? '' : typed
  const linked = linkedRow(rows, linkedId, linkedKey)
  const everything: LibraryView = linked?.isCopy
    ? { kind: 'library', id: linked.library ?? 0 }
    : { kind: 'all' }
  const view: LibraryView = following ? everything : savedView
  const collection = view.kind === 'collection' ? view.key : null
  const { data: items = [] } = useZoteroItems(collection, includeBelow)
  const viewRows = inView(rows, view, new Set(items.map(i => i.key)))
  const shown = search(viewRows, query)

  const selection = following ? (linked ? only(linked.id) : NOTHING) : chosen

  const viewName = {
    all: () => t('library.all'),
    own: () => t('library.own'),
    status: () =>
      view.kind === 'status' ? t(`papers.status.${view.status}`) : '',
    library: () =>
      libraries.find(l => view.kind === 'library' && l.id === view.id)?.name ||
      t('library.mine'),
    collection: () => collections.find(c => c.key === collection)?.name ?? '',
  }[view.kind]()
  // Whatever is done here goes on from what is shown, linked or not.
  const change = (next: {
    view?: LibraryView
    query?: string
    selection?: Selection
  }) => {
    setView(next.view ?? view)
    setTyped(next.query ?? query)
    setChosen(next.selection ?? selection)
    leaveLinked()
  }
  const choose = (next: Selection) => change({ selection: next })
  const setQuery = (next: string) => change({ query: next })
  const show = (next: LibraryView) => change({ view: next })
  const everywhere = () => show({ kind: 'all' })

  return (
    <div className="panes">
      <BarSlot>
        <div className="order-1 ms-auto pe-2">
          <SyncControl
            readAt={status.readAt ?? ''}
            onAddByHand={() => setAdding(true)}
          />
        </div>
      </BarSlot>
      {columnOpen && (
        <>
          <FitScrollArea
            className="pane shrink-0"
            style={{ width: viewsWidth }}
          >
            <div className="column-head">
              <LibraryViews
                rows={rows}
                libraries={libraries}
                collections={collections}
                view={view}
                onView={show}
              />
            </div>
          </FitScrollArea>
          <Resizer column="collections" />
        </>
      )}
      <div
        className="pane pane-list flex min-w-0 flex-col gap-1"
        style={{ width: papersWidth }}
      >
        <div className="column-head flex items-center gap-1.5">
          <Button
            size="icon-sm"
            variant="ghost"
            className="-ms-1.5"
            aria-label={t('library.toggleViews')}
            title={t('library.toggleViews')}
            aria-pressed={columnOpen}
            onClick={toggleColumn}
          >
            <PanelLeftIcon className="size-4" />
          </Button>
          <label className="flex h-8 field min-w-0 flex-1 gap-1.5">
            <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') setQuery('')
                if (e.key === 'ArrowDown' && shown[0]) {
                  e.preventDefault()
                  choose(only(shown[0].id))
                  document.getElementById('library-list')?.focus()
                }
              }}
              placeholder={t('library.search')}
              aria-label={t('library.search')}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {query !== '' && (
              <button
                type="button"
                aria-label={t('library.clearSearch')}
                onClick={() => setQuery('')}
              >
                <XIcon className="size-3.5 text-muted-foreground" />
              </button>
            )}
          </label>
        </div>
        <p className="flex gap-1.5 px-5 py-1.5 text-xs text-muted-foreground">
          <span className="truncate font-medium text-foreground">
            {viewName}
          </span>
          <span className="shrink-0 tabular-nums">
            {query.trim() === ''
              ? viewRows.length
              : t('library.found', { n: shown.length, all: viewRows.length })}
          </span>
        </p>
        {shown.length > 0 ? (
          <LibraryList
            // Starts at the top again for every search and view.
            key={`${JSON.stringify(view)} ${query}`}
            rows={shown}
            selection={selection}
            reveal={query === '' ? selection.cursor : null}
            follow={linked?.id ?? null}
            onSelect={(id, mode) =>
              choose(
                select(
                  selection,
                  shown.map(r => r.id),
                  id,
                  mode
                )
              )
            }
            onSelectAll={() =>
              choose({ ...selection, ids: shown.map(r => r.id) })
            }
            onClear={() => choose(NOTHING)}
          />
        ) : (
          !isLoading && (
            <div className="px-2 py-6 text-sm text-muted-foreground">
              <p>{query === '' ? t('library.empty') : t('library.noMatch')}</p>
              {query !== '' && view.kind !== 'all' && (
                <Button
                  variant="link"
                  size="sm"
                  className="px-0"
                  onClick={everywhere}
                >
                  {t('library.searchAll')}
                </Button>
              )}
            </div>
          )
        )}
      </div>
      <Resizer column="papers" />
      <div className="pane flex min-w-0 flex-1 flex-col">
        <SyncMessage status={status} />
        {adding && (
          <AddPaperRow
            onClose={() => setAdding(false)}
            onAdded={paper => {
              setAdding(false)
              change({
                view: { kind: 'all' },
                query: '',
                // As a Zotero item if it is one, which the list knows by its key.
                selection: only(paper.zoteroKey ?? `paper-${paper.id}`),
              })
            }}
          />
        )}
        <FitScrollArea className="min-h-0 flex-1">
          <div className="page-pad">
            <div className="page-measure pb-10">
              <LibraryDetail
                rows={rows.filter(row => selection.ids.includes(row.id))}
                onGone={row => {
                  // Another paper may have been picked meanwhile.
                  setChosen(now => (now.ids.join() === row.id ? NOTHING : now))
                  if (useUIStore.getState().focusPaperId === row.paperId)
                    leaveLinked()
                }}
              />
            </div>
          </div>
        </FitScrollArea>
      </div>
    </div>
  )
}
