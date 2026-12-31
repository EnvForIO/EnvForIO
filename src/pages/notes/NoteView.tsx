/**
 * One note of the row (`row/NoteRow.tsx`): its title, the text, and at its
 * side the outline and who links to it (`NoteSide.tsx`). The title is left out when the text begins with the same words
 * (`own-title.ts`); the name in the bar, the menu or F2 brings it back to be
 * changed. The bar has the place of the note in use. The text is handed to
 * Rust with every change and saved there; this only says how that went.
 */
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { PanelRightIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  closeEditor,
  editNote,
  noteImageUrl,
  saveNoteImage,
  suggestNoteLinks,
  useCatchUp,
  useNoteStatus,
  useOpenNote,
  type ShownNote,
} from '@/api/notes'
import { propertiesInUse, tagsInUse } from '@/api/note-tags'
import { errorText } from '@/api/papers'
import {
  NoteEditor,
  type EditorHandle,
  type TemplateField,
} from '@/components/note-editor'
import { useToday } from '@/api/tasks'
import { folderOf, noteName } from '@/lib/note-path'
import { cn } from '@/lib/utils'
import { BarSlot } from '@/components/layout/BarSlot'
import { useScaled } from '@/hooks/use-scaled'
import { useWidth } from '@/hooks/use-width'
import { WIDTHS } from '@/store/layout-store'
import type { RowThing } from '@/store/note-row'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { Button } from '@/components/ui/button'
import { NoteSide } from './NoteSide'
import { headingChanged } from './heading-changed'
import { NoteTitle } from './NoteTitle'
import { NoteTools } from './NoteTools'
import { focusSide } from './outline/focus-side'
import { useLongNoteKeys } from './outline/use-long-note-keys'
import { useNoteSide } from './outline/use-note-side'
import { WordCount } from './outline/WordCount'
import { TemplateSays, useFieldsFor } from './templates'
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
  const pane = useRef<HTMLDivElement>(null)
  const [editor, setEditor] = useState<EditorHandle | null>(null)
  const side = useNoteSide(pane)
  const linked = useWidth('linkedFrom')
  const linkedFirst = useScaled(WIDTHS.linkedFrom.first)
  const { t } = useTranslation()
  // Only what was typed in can be news as "Saved".
  const [typedIn, setTypedIn] = useState<number | null>(null) // a session
  const isNew = useUIStore(state => state.noteFocus === 'title') && isInUse
  const [renaming, setRenaming] = useState<string | null>(null) // a path
  const [isScrolled, setIsScrolled] = useState(false)
  const isRenaming = renaming === path
  // `note` may still be under the path before: then that name counts.
  const isSaid = note && saysItsName(note.text, noteName(note.path))
  const showsTitle = isNew || isRenaming || !!error || isSaid === false
  const isUnreadable = !!error
  const fields = useFieldsFor(path)
  useEffect(() => {
    if (isUnreadable) onReady()
    // Only once: what it does is the same each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUnreadable])

  const head = useRef<HTMLElement>(null)
  const rename = () => {
    // From the bar: the versions go, and the field can be reached again.
    const { historyOf, setHistoryOf } = useNotesStore.getState()
    if (historyOf !== null) flushSync(() => setHistoryOf(null))
    const field = head.current?.querySelector('textarea')
    if (!field) return setRenaming(path)
    field.focus()
    field.select()
  }
  const toText = () => editorRef.current?.focus(true)

  // By key: there and, from there, back to the text.
  useLongNoteKeys(isInUse, editorRef, () => {
    const place = pane.current?.querySelector('.note-side')
    if (!side.isShown) {
      flushSync(() => side.set(true))
      focusSide(place)
    } else if (place?.contains(document.activeElement)) {
      if (side.isOver) side.set(false)
      toText()
    } else focusSide(place)
  })

  // Only the text scrolls, so the wheel does that beside it too, except over
  // what needs it itself.
  const onWheel = (e: React.WheelEvent) => {
    const scroller = text.current?.querySelector('.cm-scroller')
    const at = e.target as Element
    if (!scroller || scroller.contains(at)) return
    const list = at.closest('.linked-from, .outline-list')
    if (list && list.scrollHeight > list.clientHeight) return
    scroller.scrollTop += e.deltaY
  }

  return (
    <div
      ref={pane}
      data-side={side.look}
      className="note-pane @container flex min-h-0 flex-1 flex-col"
      style={
        {
          '--linked': `${linked}px`,
          '--linked-first': `${linkedFirst}px`,
        } as React.CSSProperties
      }
      onWheel={onWheel}
      onKeyDown={e => {
        if (e.key !== 'F2') return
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
      {isInUse && (
        <BarSlot>
          <div className="order-2 flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            <WordCount editor={editor} />
            <Button
              data-side-button
              size="icon-sm"
              variant="ghost"
              className="app-bar-button"
              aria-label={t('outline.side')}
              aria-pressed={side.isShown}
              title={t('outline.side')}
              keys="CmdOrCtrl+Shift+O"
              onClick={() => side.set(!side.isShown)}
            >
              <PanelRightIcon />
            </Button>
          </div>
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
            onHistory={() => useNotesStore.getState().setHistoryOf(path)}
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
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {note && (
            <div className={COLUMN}>
              {fields && <TemplateSays path={path} />}
              <Troubles session={note.session} />
            </div>
          )}
          <div
            ref={text}
            // The scroll of the text itself, which does not bubble.
            onScrollCapture={e => {
              const box = e.target as Element
              if (box.classList.contains('cm-scroller'))
                setIsScrolled(box.scrollTop > roomIn(box))
            }}
            className="flex min-h-0 flex-1 flex-col *:min-h-0 [&_.cm-scroller]:[scrollbar-width:thin]"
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
                  fields={fields}
                  onTyped={() => setTypedIn(note.session)}
                  onReady={handle => {
                    editorRef.current = handle
                    setEditor(handle)
                    onReady()
                  }}
                />
              )
            )}
          </div>
        </div>
        <NoteSide
          path={path}
          next={next}
          editor={editor}
          isOver={side.isOver}
          onClose={isToText => {
            side.set(false)
            if (isToText) toText()
          }}
        />
      </div>
    </div>
  )
}

/** What is above the text while something is looked for in a wide note. */
const roomIn = (scroller: Element): number =>
  Number(scroller.closest<HTMLElement>('[data-room]')?.dataset['room'] ?? 0)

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
  fields,
  onTyped,
  onReady,
}: {
  note: ShownNote
  path: string
  isInUse: boolean
  isComing: boolean // `note` is still under the path before
  fields: TemplateField[] | undefined // of a template
  onTyped: () => void
  onReady: (editor: EditorHandle) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: status } = useNoteStatus(note.session)
  const today = useToday()
  const asked = useUIStore(state => state.noteFocus)
  // `note` may still be the one before: what is asked for is not in that.
  const focus = isInUse && !isComing ? asked : null
  const self: RowThing = { kind: 'note', id: path }
  const { key } = note
  useEffect(() => () => closeEditor(key), [key])

  // A text that went to a note of its own takes its place in the row along.
  const isElsewhere = !isComing && status && status.path !== path
  const movedTo = isElsewhere ? status.path : null
  useEffect(() => {
    if (movedTo !== null) followMove(path, movedTo)
  }, [movedTo, path])

  const isBehind = !!status?.isOutdated && status.saving === 'Saved'
  useCatchUp(path, note.session, !isComing && isBehind)

  return (
    <NoteEditor
      noteKey={note.key}
      keepsPlace
      today={fields ? undefined : today}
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
      find={typeof focus === 'object' ? focus?.find : null}
      heading={
        typeof focus === 'object' && focus && 'heading' in focus
          ? focus.heading
          : null
      }
      onHeadingShown={(written, isThere) => {
        // Gone there once: back in this note, one is where one was.
        useUIStore.setState({ noteFocus: null })
        if (!isThere)
          toast(
            t('links.headingGone', { note: noteName(path), heading: written })
          )
      }}
      onHeadingChanged={change => void headingChanged(path, change)}
      onReady={onReady}
      fields={fields}
      openTag={name => useNotesStore.getState().showTag(name)}
      tagsInUse={() => tagsInUse(queryClient)}
      properties={{ inUse: () => propertiesInUse(queryClient) }}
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
function Troubles({ session }: { session: number }) {
  const { t } = useTranslation()
  const { data: status } = useNoteStatus(session)
  if (!status) return null
  return (
    <div role="alert" className="text-ui text-soon">
      {status.saving === 'Failed' && (
        <p className="pb-2">{t('notes.notSaved', { why: status.problem })}</p>
      )}
    </div>
  )
}
