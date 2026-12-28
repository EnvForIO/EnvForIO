/**
 * Notes: the folder tree or search results at the left, the note in the
 * middle, and who links to it at the right. Before a folder is chosen, one
 * screen that offers to.
 *
 * Keys on this page: Ctrl+N a new note, Ctrl+Shift+F search.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SquarePenIcon } from 'lucide-react'
import {
  getLastNote,
  setNotesPageOpen,
  startNote,
  useNotesState,
} from '@/api/notes'
import { Button } from '@/components/ui/button'
import { folderOf } from '@/lib/note-path'
import type { NotesNotice } from '@/lib/tauri-bindings'
import { BarSlot } from '@/components/layout/BarSlot'
import { Resizer } from '@/components/layout/Resizer'
import { useWidth } from '@/hooks/use-width'
import { useUIStore } from '@/store/ui-store'
import { FolderMenu } from './FolderMenu'
import { NoteSearchField } from './NoteSearchField'
import { NoteSearchResults } from './NoteSearchResults'
import { NoteTree } from './NoteTree'
import { NotesNotices } from './NotesNotices'
import { NoteView } from './NoteView'
import { NotesWelcome } from './NotesWelcome'
import { useTreeActions } from './useTreeActions'

export function NotesPage() {
  const { data: state } = useNotesState()
  useEffect(() => {
    void setNotesPageOpen(true)
    return () => void setNotesPageOpen(false)
  }, [])

  // The note of last time, unless one was opened since.
  useEffect(() => {
    const { notePath, setNotePath } = useUIStore.getState()
    if (notePath !== null) return
    void getLastNote().then(path => {
      if (path !== null && useUIStore.getState().notePath === null)
        setNotePath(path)
    })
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
  const notePath = useUIStore(state => state.notePath)
  const width = useWidth('noteTree')
  const [search, setSearch] = useState('')
  const searchField = useRef<HTMLInputElement>(null)
  const actions = useTreeActions()
  const newNote = () => void startNote(folderOf(notePath ?? ''))

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'n' && !e.shiftKey) {
        e.preventDefault()
        void startNote(folderOf(useUIStore.getState().notePath ?? ''))
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault()
        searchField.current?.focus()
        searchField.current?.select()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="panes">
      <BarSlot>
        <div
          data-tauri-drag-region
          className="flex shrink-0 items-center gap-1 pe-1.5 ps-2"
          style={{ width }}
        >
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
        </div>
      </BarSlot>
      <div className="pane flex shrink-0 flex-col gap-2 pt-3" style={{ width }}>
        <NoteSearchField
          ref={searchField}
          search={search}
          onChange={setSearch}
        />
        {search.trim() === '' ? (
          <NoteTree actions={actions} />
        ) : (
          <NoteSearchResults search={search} isReading={isReading} />
        )}
      </div>
      <Resizer column="noteTree" />
      <div className="pane flex min-w-0 flex-1 flex-col">
        {problem !== null && (
          <p role="alert" className="border-b px-8 py-2.5 text-ui text-soon">
            {t('notes.cannotRead')}: {problem}. {t('notes.cannotReadHint')}
          </p>
        )}
        <NotesNotices notices={notices} />
        {notePath === null ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-24">
            <p className="text-sm text-muted-foreground">{t('notes.pick')}</p>
            <Button size="sm" variant="outline" onClick={newNote}>
              <SquarePenIcon />
              {t('notes.new')}
            </Button>
          </div>
        ) : (
          <NoteView path={notePath} />
        )}
      </div>
    </div>
  )
}
