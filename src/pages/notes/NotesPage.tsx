/**
 * Notes: the folder tree or search results at the left, and beside it what is
 * open, side by side (`row/NoteRow.tsx`). Before a folder is chosen, one
 * screen that offers to.
 *
 * In a smaller window the list is folded, and lies over the notes when it is
 * asked for. Keys on this page: Ctrl+N a new note, Ctrl+Shift+N one from a
 * template, Ctrl+Shift+F search, Ctrl+Shift+E export.
 */
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ListTreeIcon, SquarePenIcon, WaypointsIcon } from 'lucide-react'
import {
  keepOpenNotes,
  showLastNotes,
  startNote,
  useNotesState,
  watchNotes,
} from '@/api/notes'
import { Button } from '@/components/ui/button'
import { folderOf } from '@/lib/note-path'
import type { NotesNotice } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { BarSlot } from '@/components/layout/BarSlot'
import { Resizer } from '@/components/layout/Resizer'
import { useScaled } from '@/hooks/use-scaled'
import { useWidth } from '@/hooks/use-width'
import { useWindowWidth } from '@/hooks/use-window-width'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { FolderMenu } from './FolderMenu'
import { openGraph } from './graph/graph-store'
import { ExportDialog } from './export'
import { NoteHistory } from './history'
import { NoteSearchField } from './NoteSearchField'
import { NoteSearchResults } from './NoteSearchResults'
import { NoteTagList } from './NoteTagList'
import { NoteTree } from './NoteTree'
import { NotesNotices } from './NotesNotices'
import { NotesWelcome } from './NotesWelcome'
import { focusInUse } from './row/focus'
import { keyOf } from './row/keys'
import { NoteRow } from './row/NoteRow'
import { TemplateDialog, TemplateMenu, useTemplateStore } from './templates'
import { useTreeActions } from './useTreeActions'
import { Banner } from '@/components/ui/banner'
import { EmptyState } from '@/components/ui/empty'

const ROOM_FOR_LIST = 1150 // px of the window; a narrower one folds the list

export function NotesPage() {
  const { data: state } = useNotesState()
  useEffect(() => watchNotes(), [])

  // The notes of last time, unless one was opened since.
  useEffect(() => {
    if (useUIStore.getState().notePath === null) void showLastNotes()
    return keepOpenNotes()
  }, [])

  if (state === undefined) return null
  if (state.folder === null) return <NotesWelcome recent={state.recent} />
  return (
    <Workspace
      isReading={state.reading}
      problem={state.problem}
      notices={state.notices}
    />
  )
}

/** Whether the list shows, and whether it lies over the notes. */
function useList() {
  const isOver = useWindowWidth() < useScaled(ROOM_FOR_LIST)
  const asked = useNotesStore(state => state.listOpen)
  const setListOpen = useNotesStore(state => state.setListOpen)
  // What was asked for in the one kind of window is not meant for the other.
  const isOpen = asked?.isOver === isOver ? asked.isOpen : !isOver
  const set = (open: boolean) => setListOpen({ isOpen: open, isOver })

  // Over the notes it goes when one goes on with something else.
  useEffect(() => {
    if (!isOver || !isOpen) return
    const close = () => setListOpen(null)
    const onPointerDown = (e: PointerEvent) => {
      const at = e.target as Element
      // Its button, its menus and dialogs are its own.
      if (!at.closest('[data-note-list], [role="menu"], [role="alertdialog"]'))
        close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="menu"]')) return
      e.preventDefault() // or the row would close a note
      close()
    }
    const stopWatching = useUIStore.subscribe((now, last) => {
      if (now.noteRow !== last.noteRow) close()
    })
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      stopWatching()
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      // The focus goes on in the notes.
      const at = document.activeElement
      if (at?.closest('[data-note-list]')) focusInUse()
    }
  }, [isOver, isOpen, setListOpen])
  return { isOver, isOpen, set }
}

/** The notes side by side, or the versions of one of them over all that. */
function NotesPlace() {
  const historyOf = useNotesStore(state => state.historyOf)
  const setHistoryOf = useNotesStore(state => state.setHistoryOf)
  const isOpen = historyOf !== null

  // It goes when one goes on with another note, or to another page. A note
  // that is renamed has its new path in both stores by then.
  useEffect(() => {
    if (!isOpen) return
    const stop = useUIStore.subscribe((now, last) => {
      const { historyOf } = useNotesStore.getState()
      if (now.noteRow !== last.noteRow && now.notePath !== historyOf)
        setHistoryOf(null)
    })
    return () => {
      stop()
      setHistoryOf(null)
    }
  }, [isOpen, setHistoryOf])

  return (
    <div className="relative isolate flex min-h-0 min-w-0 flex-1">
      {/* Nobody can type into a note they do not see. */}
      <div className="isolate flex min-w-0 flex-1" inert={isOpen}>
        <NoteRow />
      </div>
      {historyOf !== null && (
        <NoteHistory
          key={keyOf({ kind: 'note', id: historyOf })}
          path={historyOf}
          onClose={() => {
            flushSync(() => setHistoryOf(null))
            focusInUse() // where the cursor was
          }}
        />
      )}
    </div>
  )
}

function Workspace({
  isReading,
  problem,
  notices,
}: {
  isReading: boolean
  problem: string | null
  notices: NotesNotice[]
}) {
  const { t } = useTranslation()
  const isEmpty = useUIStore(state => state.noteRow.items.length === 0)
  const width = useWidth('noteTree')
  const search = useNotesStore(state => state.search)
  const setSearch = useNotesStore(state => state.setSearch)
  const exportOf = useNotesStore(state => state.exportOf)
  const setExportOf = useNotesStore(state => state.setExportOf)
  const searchField = useRef<HTMLInputElement>(null)
  const list = useList()
  const setListOpen = useNotesStore(state => state.setListOpen)
  const { isOver } = list
  const actions = useTreeActions()
  const newNote = () =>
    void startNote(folderOf(useUIStore.getState().notePath ?? ''))

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'n' && !e.shiftKey) {
        e.preventDefault()
        void startNote(folderOf(useUIStore.getState().notePath ?? ''))
      } else if (key === 'n') {
        e.preventDefault()
        useTemplateStore.getState().setMenuOpen(true)
      } else if (key === 'e' && e.shiftKey) {
        e.preventDefault()
        const { exportOf, setExportOf } = useNotesStore.getState()
        const path = useUIStore.getState().notePath
        if (exportOf === null && path !== null) setExportOf(path)
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault()
        setListOpen({ isOpen: true, isOver })
        // Once the list is there to take the focus.
        requestAnimationFrame(() => {
          searchField.current?.focus()
          searchField.current?.select()
        })
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isOver, setListOpen])

  // A tag was clicked in a note.
  useEffect(
    () =>
      useNotesStore.subscribe((now, last) => {
        if (now.searchShown !== last.searchShown)
          setListOpen({ isOpen: true, isOver })
      }),
    [isOver, setListOpen]
  )

  const listLabel = t(list.isOpen ? 'notes.list.hide' : 'notes.list.show')
  const showsColumn = list.isOpen && !isOver
  return (
    <div className="panes relative">
      <BarSlot>
        <div
          data-tauri-drag-region
          className="flex shrink-0 items-center gap-0.5 pe-1.5 ps-2"
          // Its edge is that of the column below: less the arrows before it.
          style={showsColumn ? { width: `calc(${width}px - 4rem)` } : undefined}
        >
          <Button
            data-note-list
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground"
            aria-label={listLabel}
            title={listLabel}
            aria-expanded={list.isOpen}
            onClick={() => list.set(!list.isOpen)}
          >
            <ListTreeIcon />
          </Button>
          <FolderMenu actions={actions} />
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('notes.new')}
            title={t('notes.new')}
            onClick={newNote}
          >
            <SquarePenIcon />
          </Button>
          <TemplateMenu onNew={newNote} />
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('noteGraph.open')}
            title={t('noteGraph.open')}
            onClick={openGraph}
          >
            <WaypointsIcon />
          </Button>
        </div>
      </BarSlot>
      <div
        data-note-list
        data-open={list.isOpen || undefined}
        inert={!list.isOpen}
        hidden={!isOver && !list.isOpen}
        className={cn(
          'pane shrink-0 flex-col gap-2 pt-2',
          isOver ? 'note-list-over flex' : list.isOpen && 'flex'
        )}
        style={{ width }}
      >
        <NoteSearchField
          ref={searchField}
          search={search}
          onChange={setSearch}
        />
        {search.trim() === '' ? (
          <NoteTree actions={actions} />
        ) : search.trim() === '#' ? (
          <NoteTagList onPick={name => setSearch(`#${name}`)} />
        ) : (
          <NoteSearchResults search={search} isReading={isReading} />
        )}
      </div>
      {showsColumn && <Resizer column="noteTree" />}
      <div className="flex min-w-0 flex-1 flex-col">
        {(problem !== null || notices.length > 0) && (
          <div className="mb-(--gap) shrink-0 rounded-xl bg-background pb-2">
            {problem !== null && (
              <Banner status="error" className="m-2 mb-0">
                {t('notes.cannotRead', { why: problem })}
              </Banner>
            )}
            <NotesNotices notices={notices} />
          </div>
        )}
        {isEmpty ? (
          <div className="pane">
            <EmptyState
              title={t('notes.pick')}
              description={t('notes.pickHint')}
            >
              <Button size="sm" variant="outline" onClick={newNote}>
                <SquarePenIcon />
                {t('notes.new')}
              </Button>
            </EmptyState>
          </div>
        ) : (
          <NotesPlace />
        )}
        <TemplateDialog />
        {exportOf !== null && (
          <ExportDialog
            key={exportOf}
            path={exportOf}
            onClose={() => setExportOf(null)}
          />
        )}
      </div>
    </div>
  )
}
