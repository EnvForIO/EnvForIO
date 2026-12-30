/**
 * The Library with Zotero connected: collections (folded away by hand, or
 * where they have no room), the list, and the selected paper. All of it is the copy of the last sync.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NetworkIcon, SearchIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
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
import { neighbour } from '@/lib/neighbour'
import {
  useLibraryPart,
  useLibraryStore,
  type LibraryView,
} from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import { AddPaperRow } from './AddPaperRow'
import { LibraryDetail } from './LibraryDetail'
import { LibraryList } from './LibraryList'
import { LibraryViews } from './LibraryViews'
import { FolderMap } from './map/FolderMap'
import { SortMenu } from './SortMenu'
import { SyncControl } from './SyncControl'
import { SyncMessage } from './SyncMessage'
import { useViewsRoom } from './use-views-room'
import { ViewsToggle } from './ViewsToggle'
import { inView, search, sorted, type LibraryRow } from './library'
import { NOTHING, only, select, type Selection } from '@/lib/selection'
import { useLibrary } from './use-library'
import { focusList, usePaperKeys } from './use-paper-keys'

/** What to do when a part of the library has no papers. */
const emptyText = ({ kind }: LibraryView) =>
  kind === 'status' || kind === 'own'
    ? (`library.empty.${kind}` as const)
    : 'library.empty.zotero'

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
  const order = useLibraryStore(state => state.order)
  const { measured, hasRoom } = useViewsRoom()
  const viewsWidth = useWidth('collections')
  const papersWidth = useWidth('papers')
  const [typed, setTyped] = useLibraryPart('typed')
  const [adding, setAdding] = useState(false)
  const [chosen, setChosen] = useLibraryPart('chosen')
  // Also with a paper picked: then the map shows which one it is.
  const [onMap, setOnMap] = useLibraryPart('onMap')
  const reveal = useLibraryStore(state => state.reveal)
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
  const shown = sorted(search(viewRows, query), order)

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
  // Another folder shows its map, not the paper of the one before.
  const show = (next: LibraryView) => {
    setOnMap(false)
    change({ view: next, selection: NOTHING })
  }
  const everywhere = () => show({ kind: 'all' })

  const chosenRows = rows.filter(row => selection.ids.includes(row.id))
  const onLetter = usePaperKeys(chosenRows, () => setOnMap(false))
  const isMap = viewRows.length > 0 && (onMap || selection.ids.length === 0)

  const hasColumn = columnOpen && hasRoom
  const views = (onView: (next: LibraryView) => void) => (
    <LibraryViews
      rows={rows}
      libraries={libraries}
      collections={collections}
      view={view}
      onView={onView}
    />
  )

  return (
    <div className="panes" ref={measured}>
      <BarSlot>
        <div className="order-1 ms-auto pe-2">
          <SyncControl
            readAt={status.readAt ?? ''}
            onAddByHand={() => setAdding(true)}
          />
        </div>
      </BarSlot>
      {hasColumn && (
        <>
          <FitScrollArea
            className="pane shrink-0"
            style={{ width: viewsWidth }}
          >
            <div className="column-head">{views(show)}</div>
          </FitScrollArea>
          <Resizer column="collections" />
        </>
      )}
      <div
        className="pane pane-list flex min-w-0 flex-col gap-1"
        style={{ width: papersWidth }}
      >
        <div className="column-head flex items-center gap-1.5">
          <ViewsToggle hasRoom={hasRoom}>
            {close =>
              views(next => {
                show(next)
                close()
              })
            }
          </ViewsToggle>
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
                  focusList()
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
        <div className="flex items-center gap-1.5 px-5 py-1.5 text-xs text-muted-foreground">
          {/* The column says both, if it is there. */}
          {!hasColumn && (
            <span className="truncate font-medium text-foreground">
              {viewName}
            </span>
          )}
          {(!hasColumn || query.trim() !== '') && (
            <span className="shrink-0 tabular-nums">
              {query.trim() === ''
                ? viewRows.length
                : t('library.found', { n: shown.length, all: viewRows.length })}
            </span>
          )}
          {viewRows.length > 1 && !isMap && (
            <button
              type="button"
              aria-label={t('library.toMap', { name: viewName })}
              onClick={() => setOnMap(true)}
              className="-my-1 flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-primary first:-ms-2 hover:bg-accent"
            >
              <NetworkIcon className="size-3.5" />
              {/* No room for the word beside a name and what was found. */}
              {(hasColumn || query.trim() === '') && t('paperMap.open')}
            </button>
          )}
          <SortMenu />
        </div>
        {shown.length > 0 ? (
          <LibraryList
            // Starts at the top again for every search, view and order.
            key={`${JSON.stringify(view)} ${order} ${query}`}
            name={`${JSON.stringify(view)} ${order} ${query}`}
            rows={shown}
            selection={selection}
            reveal={query === '' ? selection.cursor : null}
            follow={linked?.id ?? (isMap ? selection.cursor : reveal)}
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
            onLetter={onLetter}
          />
        ) : (
          !isLoading && (
            <div className="px-2 py-6 text-sm text-muted-foreground">
              <p>{t(query === '' ? emptyText(view) : 'library.noMatch')}</p>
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
        {isMap && (
          <div data-still className="min-h-0 flex-1">
            <FolderMap
              name={viewName}
              rows={viewRows}
              selected={selection.cursor}
              onSelect={id => {
                setOnMap(id !== null)
                choose(id === null ? NOTHING : only(id))
              }}
              onOpen={() => setOnMap(false)}
            />
          </div>
        )}
        <FitScrollArea className={isMap ? 'hidden' : 'min-h-0 flex-1'}>
          <div className="page-pad page-item">
            <div className="page-measure pb-10">
              <LibraryDetail
                rows={chosenRows}
                onGone={row => {
                  const ids = shown.map(r => r.id)
                  const next = neighbour(ids, row.id)
                  const isLinked =
                    useUIStore.getState().focusPaperId === row.paperId
                  // Another paper may have been picked meanwhile.
                  setChosen(now =>
                    !isLinked && now.ids.join() !== row.id
                      ? now
                      : next === null
                        ? NOTHING
                        : only(next)
                  )
                  if (isLinked) leaveLinked()
                }}
              />
            </div>
          </div>
        </FitScrollArea>
      </div>
    </div>
  )
}
