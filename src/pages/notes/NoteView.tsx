/**
 * One note: its folder, its title, the text, and who links to it. The text
 * is handed to Rust with every change and saved there; this only says how
 * that went.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import {
  closeEditor,
  editNote,
  noteImageUrl,
  reopenNote,
  saveNoteImage,
  suggestNoteLinks,
  useNoteStatus,
  useOpenNote,
  type ShownNote,
} from '@/api/notes'
import { errorText } from '@/api/papers'
import { NoteEditor } from '@/components/note-editor'
import { folderOf, noteName } from '@/lib/note-path'
import type { NoteStatus } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { BarSlot } from '@/components/layout/BarSlot'
import { useUIStore } from '@/store/ui-store'
import { LinkedFrom } from './LinkedFrom'
import { NoteTitle } from './NoteTitle'
import { followLink } from './follow-link'
import { followMove } from './useTreeActions'

// As wide as the text in the editor, so all of it shares one edge. At the
// left, so the text does not jump between notes with and without links.
const COLUMN = 'note-column'

export function NoteView({ path }: { path: string }) {
  const { data: note, error, isPlaceholderData } = useOpenNote(path)
  const text = useRef<HTMLDivElement>(null)
  useEffect(() => closeEditor, [])
  // Only what was typed in can be news as "Saved".
  const [typedIn, setTypedIn] = useState<number | null>(null) // a session
  return (
    <div className="@container min-h-0 flex-1">
      <BarSlot>
        <div
          data-tauri-drag-region
          className="order-1 flex min-w-0 flex-1 items-baseline gap-3 ps-6 pe-3 text-xs text-muted-foreground"
        >
          <span data-tauri-drag-region className="truncate">
            {[
              ...folderOf(path).split('/').filter(Boolean),
              noteName(path),
            ].join(' / ')}
          </span>
          {note && note.session === typedIn && (
            <SavedSign session={note.session} />
          )}
        </div>
      </BarSlot>
      <div className="flex h-full flex-col @3xl:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header
            className={cn(COLUMN, 'pt-[calc(var(--page-top)+0.125rem)] pb-2')}
          >
            <NoteTitle
              key={path}
              path={path}
              onDone={() =>
                text.current
                  ?.querySelector<HTMLElement>('[contenteditable="true"]')
                  ?.focus()
              }
            />
            {note && <Troubles session={note.session} />}
          </header>
          <div
            ref={text}
            className="min-h-0 flex-1 [&_.cm-content]:ms-0! [&_.cm-scroller]:[scrollbar-width:thin]"
          >
            {error ? (
              <p className={cn(COLUMN, 'text-sm text-muted-foreground')}>
                {errorText(error)}
              </p>
            ) : (
              note && (
                <Text
                  note={note}
                  path={path}
                  isComing={isPlaceholderData}
                  onTyped={() => setTypedIn(note.session)}
                />
              )
            )}
          </div>
        </div>
        <LinkedFrom path={path} />
      </div>
    </div>
  )
}

function Text({
  note,
  path,
  isComing,
  onTyped,
}: {
  note: ShownNote
  path: string
  isComing: boolean // `note` is still the one before
  onTyped: () => void
}) {
  const queryClient = useQueryClient()
  const { data: status } = useNoteStatus(note.session)
  const focus = useUIStore(state => state.noteFocus)

  // A text that went to a note of its own takes the page along.
  const isElsewhere = !isComing && status && status.path !== path
  const movedTo = isElsewhere ? status.path : null
  useEffect(() => {
    if (movedTo !== null && useUIStore.getState().notePath === path)
      followMove(path, movedTo)
  }, [movedTo, path])

  // The file has something new that this session's text has not.
  const isOutdated = !isComing && (status?.isOutdated ?? false)
  useEffect(() => {
    if (isOutdated) reopenNote(queryClient, path)
  }, [isOutdated, note.session, queryClient, path])

  return (
    <NoteEditor
      noteKey={note.key}
      initialText={note.text}
      outside={note.outside}
      onChange={text => {
        onTyped()
        editNote(queryClient, note.session, text)
      }}
      suggestLinks={query => suggestNoteLinks(path, query)}
      openLink={target => void followLink(path, target)}
      saveImage={file => saveNoteImage(path, file)}
      imageUrl={image => noteImageUrl(path, image)}
      autoFocus={focus === 'text'}
    />
  )
}

/** "Saved" once the typing rests, nothing while it goes on. */
function SavedSign({ session }: { session: number }) {
  const { t } = useTranslation()
  const { data: status } = useNoteStatus(session)
  return (
    <span
      role="status"
      className={cn(
        'shrink-0 transition-opacity duration-300',
        status?.saving !== 'Saved' && 'opacity-0'
      )}
    >
      {status?.saving === 'Saved' && t('notes.saved')}
    </span>
  )
}

/** What the user has to know about the last saving, if anything. */
function Troubles({ session }: { session: number }) {
  const { t } = useTranslation()
  const { data: status } = useNoteStatus(session)
  if (!status) return null
  return (
    <div role="alert" className="flex flex-col gap-2 text-ui text-soon">
      {status.saving === 'Failed' && (
        <p className="pt-2">{t('notes.notSaved', { why: status.problem })}</p>
      )}
      <OtherVersion status={status} />
    </div>
  )
}

function OtherVersion({ status }: { status: NoteStatus }) {
  const { t } = useTranslation()
  const other = status.otherVersion
  if (other === null) return null
  return (
    <p className="pt-2">
      {t('notes.changedOutside', { name: noteName(other) })}{' '}
      <button
        type="button"
        className="rounded-sm text-primary hover:underline"
        onClick={() => useUIStore.getState().openNote(other)}
      >
        {t('notes.openOther')}
      </button>
    </p>
  )
}
