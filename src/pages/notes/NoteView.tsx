/**
 * One note of the row (`row/NoteRow.tsx`): its title, the text, and who links
 * to it. The title is left out when the text begins with the same words
 * (`own-title.ts`); the name in the bar, the menu or F2 brings it back to be
 * changed. The bar has the place of the note in use. The text is handed to
 * Rust with every change and saved there; this only says how that went.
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
import { NoteEditor, type EditorHandle } from '@/components/note-editor'
import { folderOf, noteName } from '@/lib/note-path'
import type { NoteStatus } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { BarSlot } from '@/components/layout/BarSlot'
import { useScaled } from '@/hooks/use-scaled'
import { useWidth } from '@/hooks/use-width'
import { WIDTHS } from '@/store/layout-store'
import type { RowThing } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { NoteHistory } from './history'
import { LinkedFrom } from './LinkedFrom'
import { NoteTitle } from './NoteTitle'
import { NoteTools } from './NoteTools'
import { saysItsName } from './own-title'
import { LinkCard } from './LinkCard'
import { followFrom } from './row/open-in-row'
import { PanelHead } from './row/PanelHead'
import { followMove } from './useTreeActions'
import { tip } from '@/lib/tip'

// As wide as the text in the editor, so all of it shares one edge: see
// `.note-pane` in pages.css.
const COLUMN = 'note-column'

export function NoteView({
  path,
  isInUse,
  hasBar,
  next,
  editorRef,
  onReady,
  onClose,
}: {
  path: string
  isInUse: boolean
  hasBar: boolean // its place is in the bar
  /** What is open from this one (`nameOfThing`). */
  next: string | undefined
  editorRef: React.RefObject<EditorHandle | null>
  /** The text is drawn, or cannot be. */
  onReady: () => void
  onClose: (() => void) | undefined
}) {
  const { data: note, error, isPlaceholderData } = useOpenNote(path)
  const text = useRef<HTMLDivElement>(null)
  const linked = useWidth('linkedFrom')
  const linkedFirst = useScaled(WIDTHS.linkedFrom.first)
  // Only what was typed in can be news as "Saved".
  const [typedIn, setTypedIn] = useState<number | null>(null) // a session
  const isNew = useUIStore(state => state.noteFocus === 'title') && isInUse
  const [renaming, setRenaming] = useState<string | null>(null) // a path
  const [isScrolled, setIsScrolled] = useState(false)
  const [showsHistory, setShowsHistory] = useState(false)
  const isRenaming = renaming === path
  // `note` may still be under the path before: then that name counts.
  const isSaid = note && saysItsName(note.text, noteName(note.path))
  const showsTitle = isNew || isRenaming || !!error || isSaid === false
  const isUnreadable = !!error
  useEffect(() => {
    if (isUnreadable) onReady()
    // Only once: what it does is the same each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUnreadable])

  const head = useRef<HTMLElement>(null)
  const rename = () => {
    const field = head.current?.querySelector('textarea')
    if (!field) return setRenaming(path)
    field.focus()
    field.select()
  }
  const toText = () => editorRef.current?.focus(true)

  // Only the text scrolls, so the wheel does that beside it too, except over
  // links that need it themselves.
  const onWheel = (e: React.WheelEvent) => {
    const scroller = text.current?.querySelector('.cm-scroller')
    const at = e.target as Element
    if (!scroller || scroller.contains(at) || showsHistory) return
    const links = at.closest('.linked-from')
    if (links && links.scrollHeight > links.clientHeight) return
    scroller.scrollTop += e.deltaY
  }

  return (
    <div
      className="note-pane @container flex min-h-0 flex-1 flex-col"
      style={
        {
          '--linked': `${linked}px`,
          '--linked-first': `${linkedFirst}px`,
        } as React.CSSProperties
      }
      onWheel={onWheel}
      onKeyDown={e => {
        if (e.key !== 'F2' || showsHistory) return
        e.preventDefault()
        rename()
      }}
    >
      {hasBar && (
        <BarSlot>
          <Place path={path} onRename={rename}>
            {note && note.session === typedIn && (
              <SavedSign session={note.session} />
            )}
          </Place>
        </BarSlot>
      )}
      <PanelHead
        ref={head}
        name={noteName(path)}
        isScrolled={isScrolled}
        onClose={onClose}
        tools={
          <NoteTools
            path={path}
            onRename={rename}
            onHistory={() => setShowsHistory(true)}
          />
        }
      >
        {showsTitle && (
          <div className={cn(COLUMN, 'min-w-0 flex-1 pt-(--page-top) pb-1')}>
            <NoteTitle
              key={path}
              path={path}
              isAsked={isNew || isRenaming}
              onDone={toText}
              onLeft={() => setRenaming(null)}
            />
          </div>
        )}
      </PanelHead>
      <div className="relative flex min-h-0 flex-1 flex-col @3xl:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {note && (
            <div className={COLUMN}>
              <Troubles path={path} session={note.session} />
            </div>
          )}
          <div
            ref={text}
            // The scroll of the text itself, which does not bubble.
            onScrollCapture={e => {
              const box = e.target as Element
              if (box.classList.contains('cm-scroller'))
                setIsScrolled(box.scrollTop > 0)
            }}
            className="min-h-0 flex-1 [&_.cm-scroller]:[scrollbar-width:thin]"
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
                  isInUse={isInUse}
                  isComing={isPlaceholderData}
                  onTyped={() => setTypedIn(note.session)}
                  onReady={handle => {
                    editorRef.current = handle
                    onReady()
                  }}
                />
              )
            )}
          </div>
        </div>
        <LinkedFrom path={path} next={next} />
      </div>
      {showsHistory && (
        <div
          className="absolute inset-0 z-10 flex flex-col bg-background empty:hidden"
          onKeyDown={e => {
            if (e.key !== 'Escape' || e.defaultPrevented) return
            if (e.nativeEvent.isComposing) return
            e.preventDefault() // or the row would close a note
            setShowsHistory(false)
          }}
        >
          <NoteHistory
            path={path}
            onClose={() => {
              setShowsHistory(false)
              toText()
            }}
          />
        </div>
      )}
    </div>
  )
}

/** In the bar: the folder and the name, a click on which renames. */
function Place({
  path,
  onRename,
  children,
}: {
  path: string
  onRename: () => void
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const folder = folderOf(path).split('/').filter(Boolean).join(' / ')
  return (
    <div
      data-tauri-drag-region
      className="order-1 flex min-w-0 flex-1 items-baseline gap-3 ps-6 pe-3 text-xs text-muted-foreground"
    >
      <span data-tauri-drag-region className="flex min-w-0 whitespace-pre">
        {folder && (
          <span data-tauri-drag-region className="shrink-[4] truncate">
            {folder}
          </span>
        )}
        {folder && ' / '}
        <button
          type="button"
          {...tip(t('notes.rename'), 'F2')}
          onClick={onRename}
          className="truncate rounded-sm hover:text-foreground hover:underline"
        >
          {noteName(path)}
        </button>
      </span>
      {children}
    </div>
  )
}

function Text({
  note,
  path,
  isInUse,
  isComing,
  onTyped,
  onReady,
}: {
  note: ShownNote
  path: string
  isInUse: boolean
  isComing: boolean // `note` is still under the path before
  onTyped: () => void
  onReady: (editor: EditorHandle) => void
}) {
  const queryClient = useQueryClient()
  const { data: status } = useNoteStatus(note.session)
  const asked = useUIStore(state => state.noteFocus)
  const focus = isInUse ? asked : null
  const self: RowThing = { kind: 'note', id: path }
  const { key } = note
  useEffect(() => () => closeEditor(key), [key])

  // A text that went to a note of its own takes its place in the row along.
  const isElsewhere = !isComing && status && status.path !== path
  const movedTo = isElsewhere ? status.path : null
  useEffect(() => {
    if (movedTo !== null) followMove(path, movedTo)
  }, [movedTo, path])

  // The file has something new that this session's text has not.
  const isOutdated = !isComing && (status?.isOutdated ?? false)
  useEffect(() => {
    if (isOutdated) reopenNote(queryClient, path)
  }, [isOutdated, note.session, queryClient, path])

  return (
    <NoteEditor
      noteKey={note.key}
      keepsPlace
      initialText={note.text}
      outside={note.outside}
      onChange={text => {
        onTyped()
        editNote(queryClient, note.session, text)
      }}
      suggestLinks={query => suggestNoteLinks(path, query)}
      opensBeside
      openLink={(target, how) => void followFrom(self, path, target, how)}
      previewLink={target => <LinkCard from={path} target={target} />}
      saveImage={file => saveNoteImage(path, file)}
      imageUrl={image => noteImageUrl(path, image)}
      autoFocus={focus === 'text'}
      startAfter={typeof focus === 'object' ? focus?.after : null}
      onReady={onReady}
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
        'shrink-0 transition-opacity duration-200',
        status?.saving !== 'Saved' && 'opacity-0'
      )}
    >
      {status?.saving === 'Saved' && t('notes.saved')}
    </span>
  )
}

/** What the user has to know about the last saving, if anything. */
function Troubles({ path, session }: { path: string; session: number }) {
  const { t } = useTranslation()
  const { data: status } = useNoteStatus(session)
  if (!status) return null
  return (
    <div role="alert" className="flex flex-col gap-2 text-ui text-soon">
      {status.saving === 'Failed' && (
        <p className="pb-2">{t('notes.notSaved', { why: status.problem })}</p>
      )}
      <OtherVersion path={path} status={status} />
    </div>
  )
}

function OtherVersion({ path, status }: { path: string; status: NoteStatus }) {
  const { t } = useTranslation()
  const other = status.otherVersion
  if (other === null) return null
  return (
    <p className="pb-2">
      {t('notes.changedOutside', { name: noteName(other) })}{' '}
      <button
        type="button"
        className="rounded-sm text-primary hover:underline"
        onClick={() =>
          useUIStore
            .getState()
            .openBeside({ kind: 'note', id: path }, { kind: 'note', id: other })
        }
      >
        {t('notes.openOther')}
      </button>
    </p>
  )
}
