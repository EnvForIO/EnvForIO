/**
 * Notes: the only place the frontend calls the notes commands.
 *
 * Rust owns the text once it is typed: `editNote` hands over every change at
 * once, and Rust saves it when the typing pauses. So nothing has to be saved
 * here before going to another note or closing the window.
 *
 * Other programs change notes too, so Rust says when to read again:
 * `notes-changed` for all of it, `note-saved` after it wrote a text.
 */
import { useEffect } from 'react'
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { convertFileSrc } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import {
  commands,
  unwrapResult,
  type AppError,
  type LinkTarget,
  type MovedNote,
  type NotesNotice,
  type NoteStatus,
  type OpenNote,
} from '@/lib/tauri-bindings'
import type { LinkSuggestion, OutsideChange } from '@/components/note-editor'
import { editorOf } from '@/components/note-editor/open-editors'
import { movedPath, noteName } from '@/lib/note-path'
import { notesIn } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { suggestHeadings } from './note-links'
import { errorText } from './papers'
import { inRow } from '@/i18n/words'

type UI = ReturnType<typeof useUIStore.getState>

export const noteKeys = {
  all: ['notes'] as const,
  state: ['notes', 'state'] as const,
  tree: ['notes', 'tree'] as const,
  open: (path: string) => ['notes', 'open', path] as const,
  // What a saved text changes:
  written: ['notes', 'written'] as const,
  status: (session: number) => ['notes', 'written', 'status', session] as const,
  linking: (to: LinkTarget) => ['notes', 'written', 'linking', to] as const,
  last: ['notes', 'written', 'last'] as const,
  todos: ['notes', 'written', 'todos'] as const,
  graph: ['notes', 'written', 'graph'] as const,
  search: (search: string) => ['notes', 'written', 'search', search] as const,
  behind: (from: string, target: string) =>
    ['notes', 'written', 'behind', from, target] as const,
  unlinked: (path: string, most: number) =>
    ['notes', 'written', 'unlinked', path, most] as const,
  peek: (path: string, heading: string | null) =>
    ['notes', 'written', 'peek', path, heading] as const,
}

export const unlinkedKey = noteKeys.unlinked

/** Reads again what Rust says has changed. Call once, in the main window. */
export function useNotesSync(): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    const on = (event: string, queryKey: readonly string[]) =>
      listen(event, () => void queryClient.invalidateQueries({ queryKey }))
    const stops = [
      on('notes-changed', noteKeys.all),
      on('note-saved', noteKeys.written),
      on('note-saved', noteKeys.tree), // a conflict adds a note
      on('note-saved', noteKeys.state), // and is told there
    ]
    return () => stops.forEach(stop => void stop.then(s => s()))
  }, [queryClient])
}

// ---------------------------------------------------------------------------
// Typing

// Changes on their way to Rust, by session. One is sent at a time and only
// the latest waits, so they arrive in order and never pile up.
const waiting = new Map<number, string>()
let sending: Promise<void> | null = null
/** How often each session was typed in. */
const edits = new Map<number, number>()
/** The editor's whole text after its last change, by session. */
const lastText = new Map<number, string>()

async function send(): Promise<void> {
  for (const [session, text] of waiting) {
    waiting.delete(session)
    const result = await commands.editNote(session, text)
    if (result.status === 'error') toast.error(errorText(result.error))
  }
  sending = null // at once: a change after this starts a new round
}

/** Hands the note's whole text to Rust. */
export function editNote(
  queryClient: QueryClient,
  session: number,
  text: string
): void {
  edits.set(session, (edits.get(session) ?? 0) + 1)
  lastText.set(session, text)
  waiting.set(session, text)
  sending ??= send()
  queryClient.setQueryData<NoteStatus>(noteKeys.status(session), status =>
    status?.saving === 'Saved' ? { ...status, saving: 'Waiting' } : status
  )
}

/** Runs a command once Rust has everything typed before it. */
export async function afterTyping<T>(run: () => Promise<T>): Promise<T> {
  while (sending) await sending
  return run()
}

// ---------------------------------------------------------------------------
// Reading

/** Why something failed, in words. Not in the query, which keeps them when
 *  the language changes. */
const withProblem = <T extends { problem: AppError | null }>(
  told: T
): Omit<T, 'problem'> & { problem: string | null } => ({
  ...told,
  problem: told.problem && errorText(told.problem),
})

export const useNotesState = () =>
  useQuery({
    queryKey: noteKeys.state,
    queryFn: () => commands.getNotesState(),
    select: withProblem,
  })

export const useNoteTree = () =>
  useQuery({ queryKey: noteKeys.tree, queryFn: () => commands.listNotes() })

/** A note in the editor. `key` stays the same while the editor may stay. */
export interface ShownNote extends OpenNote {
  key: string
  /** The change that led from the text shown before to this one, if any. */
  outside: OutsideChange | null
}

/** The notes on screen by path, also right after one got another path. */
const shownLast = new Map<string, ShownNote>()

function remember(note: ShownNote): ShownNote {
  shownLast.set(note.path, note)
  return note
}

/** The editor with this key is gone: the next one of its note starts with the
 *  text it is given. */
export function closeEditor(key: string): void {
  for (const [path, note] of shownLast)
    if (note.key === key) shownLast.delete(path)
}

/** The editor that has the note at `path` now, if there is one. */
export const editorAt = (path: string) => {
  const note = shownLast.get(path)
  return note && editorOf(note.key)
}

// By path. The editor of a note goes along when the note moves.
const editorKeys = new Map<string, string>()

/** What was at `from`, a note or a folder, is at `to`. */
export function moveEditors(from: string, to: string): void {
  if (from === to) return
  for (const [path, key] of [...editorKeys]) {
    const now = movedPath(path, from, to)
    if (now === path) continue
    editorKeys.set(now, key)
    editorKeys.delete(path)
    const shown = shownLast.get(path)
    if (shown) shownLast.set(now, { ...shown, path: now })
    shownLast.delete(path)
  }
}

/** Another folder: a note there may have the same path as one here. */
export function forgetEditors(): void {
  editorKeys.clear()
  shownLast.clear()
}

/**
 * What to show after `opened` was read again. Another `session` than before
 * means the text was changed outside the editor: that is told as a change, so
 * the editor can stay.
 */
function shownNote(opened: OpenNote, shown: ShownNote | undefined): ShownNote {
  const { session, path, text } = opened
  // The text for an editor that starts now; one that is there has it.
  if (shown?.session === session) return { ...shown, path, text }
  const key = editorKeys.get(path) ?? `${session}`
  editorKeys.set(path, key)
  if (shown?.key !== key) return { ...opened, key, outside: null }
  // Bringing a change in counts as an edit too. So where nothing is known of
  // the last one, the editor has not got it yet: this one then holds both.
  const from = lastText.get(shown.session) ?? shown.outside?.from ?? shown.text
  return { ...opened, key, outside: { id: session, from, text } }
}

/** The note to edit. */
export function useOpenNote(path: string) {
  const queryClient = useQueryClient()
  const queryKey = noteKeys.open(path)
  return useQuery({
    queryKey,
    queryFn: async () => {
      const shownNow = () =>
        queryClient.getQueryData<ShownNote>(queryKey) ?? shownLast.get(path)
      const editsNow = () => edits.get(shownNow()?.session ?? -1)
      let before = editsNow()
      const opened = await afterTyping(() => {
        before = editsNow()
        return commands.openNote(path, shownNow()?.session ?? null)
      })
      // Typed while this was on its way: keep the text on screen. If the
      // file did change, Rust finds out when it saves, and keeps both.
      const shown = shownNow()
      if (shown && editsNow() !== before) {
        // It may have something new to show: ask again when the typing rests.
        setTimeout(() => void queryClient.invalidateQueries({ queryKey }), 500)
        return shown
      }
      return remember(shownNote(unwrapResult(opened), shown))
    },
    // When the same text gets another path (a rename, a conflict) the editor
    // must stay as it is, not go away until this has the answer.
    placeholderData: keepPreviousData,
    gcTime: 0, // read again each time it is opened
    staleTime: 0,
    retry: false,
  })
}

const READ_AGAIN_AFTER = 1000 // ms

/** The file has something that the text on screen, the one of `session`, has
 *  not. It is read as soon as nothing typed waits to be saved, and again until
 *  it is there: a read can come to nothing, as when it meets a new letter. */
export function useCatchUp(
  path: string,
  session: number,
  isBehind: boolean
): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!isBehind) return
    const read = () =>
      void queryClient.invalidateQueries(
        { queryKey: noteKeys.open(path) },
        { cancelRefetch: false } // or a slow drive would never get to answer
      )
    read()
    const timer = setInterval(read, READ_AGAIN_AFTER)
    return () => clearInterval(timer)
  }, [queryClient, path, session, isBehind])
}

export const useNoteStatus = (session: number) =>
  useQuery({
    queryKey: noteKeys.status(session),
    queryFn: async () => unwrapResult(await commands.getNoteStatus(session)),
    select: withProblem,
    retry: false,
  })

/** The note left last before today's work; see `left.rs`. */
export const useLastNote = () =>
  useQuery({
    queryKey: noteKeys.last,
    queryFn: async () => unwrapResult(await commands.getLastNote()),
    staleTime: 0, // the day goes on
  })

/** The notes that link to a note, idea, project or paper. */
export const useLinkingNotes = (to: LinkTarget) =>
  useQuery({
    queryKey: noteKeys.linking(to),
    queryFn: async () => unwrapResult(await commands.listLinkingNotes(to)),
  })

/** All notes with what they link to. The names of ideas, papers, projects and
 *  runs are in it too, so it is read again each time it is opened. */
export const useNotesGraph = () =>
  useQuery({
    queryKey: noteKeys.graph,
    queryFn: async () => unwrapResult(await commands.getNotesGraph()),
    staleTime: 0,
  })

/** Notes with every word of `search`; keeps the last ones while typing. */
export const useNoteSearch = (search: string) =>
  useQuery({
    queryKey: noteKeys.search(search.trim()),
    queryFn: () => commands.searchNotes(search),
    enabled: search.trim() !== '',
    placeholderData: keepPreviousData,
    gcTime: 10_000, // one entry per letter typed
  })

const PEEK_FOR = 30_000 // ms; any change of a note reads it again

/** Where a link leads, for the card on it. Looks only; see `followLink`. */
export const useLinkBehind = (from: string, target: string) =>
  useQuery({
    queryKey: noteKeys.behind(from, target),
    queryFn: () => followNoteLink(from, target),
    staleTime: PEEK_FOR,
    gcTime: PEEK_FOR,
    retry: false,
  })

/** The beginning of a note, or of the part under a heading, to read only. */
export const useNotePeek = (path: string, heading: string | null) =>
  useQuery({
    queryKey: noteKeys.peek(path, heading),
    queryFn: async () => unwrapResult(await commands.peekNote(path, heading)),
    staleTime: PEEK_FOR,
    gcTime: PEEK_FOR,
    retry: false,
  })

/** An image as an address the window can load, given its path in a note. */
export function noteImageUrl(note: string, path: string): string {
  if (/^data:/i.test(path)) return path
  return `${convertFileSrc(path, 'note-image')}?from=${encodeURIComponent(note)}`
}

/** After `[[`: what to link to, and after `[[Name#` its headings. */
export async function suggestNoteLinks(
  from: string,
  search: string
): Promise<LinkSuggestion[]> {
  const headings = search.includes('#')
    ? await suggestHeadings(from, search)
    : null
  return headings ?? unwrapResult(await commands.suggestNoteLinks(from, search))
}

export const followNoteLink = async (from: string, target: string) =>
  unwrapResult(await commands.followNoteLink(from, target))

// ---------------------------------------------------------------------------
// Changing. Rust says `notes-changed` after each, so nothing is refetched
// here. They fail with an error whose text is for the user (`errorText`).

export const openNotesFolder = async (path: string) =>
  unwrapResult(await afterTyping(() => commands.openNotesFolder(path)))

export const createNotesFolder = async (parent: string, name: string) =>
  unwrapResult(
    await afterTyping(() => commands.createNotesFolder(parent, name))
  )

export const createNote = async (folder: string, name: string | null = null) =>
  unwrapResult(await afterTyping(() => commands.createNote(folder, name)))

export const createNoteFolder = async (parent: string) =>
  unwrapResult(await commands.createNoteFolder(parent))

/** Tells when some links could not be updated. */
async function moved(run: () => Promise<MovedNote>): Promise<string> {
  const result = await run()
  if (result.notRelinked.length > 0)
    toast.warning(
      i18n.t('notes.notRelinked', {
        notes: inRow(...result.notRelinked.map(noteName)),
      })
    )
  return result.path
}

export const renameNote = (path: string, name: string) =>
  moved(async () =>
    unwrapResult(await afterTyping(() => commands.renameNote(path, name)))
  )

export const moveNote = (path: string, folder: string) =>
  moved(async () =>
    unwrapResult(await afterTyping(() => commands.moveNote(path, folder)))
  )

export const deleteNote = async (path: string) =>
  unwrapResult(await afterTyping(() => commands.deleteNote(path)))

export const countNoteFolder = async (path: string) =>
  unwrapResult(await commands.countNoteFolder(path))

export const revealNote = async (path: string) =>
  unwrapResult(await commands.revealNote(path))

export async function saveNoteImage(note: string, file: File): Promise<string> {
  const bytes = Array.from(new Uint8Array(await file.arrayBuffer()))
  return unwrapResult(await commands.saveNoteImage(note, file.name, bytes))
}

/** The user has read `seen`, of `NotesState.notices`. */
export const dismissNoteNotices = (seen: NotesNotice[]) =>
  commands.dismissNoteNotices(seen)

let watching = 0

/** While something on screen shows the notes, what other programs change is
 *  looked for every few seconds. Returns what ends it. */
export function watchNotes(): () => void {
  if (++watching === 1) void commands.setNotesPageOpen(true)
  return () => {
    // One page may take the place of another: that is no end.
    setTimeout(() => {
      if (--watching === 0) void commands.setNotesPageOpen(false)
    })
  }
}

/** Opens today's note, or the Notes page when there is no folder yet. A new
 *  one starts with the line My Day has for today. */
export async function openDailyNote(): Promise<void> {
  // That line may be in the middle of being typed: leaving it saves it.
  if (document.activeElement instanceof HTMLInputElement)
    document.activeElement.blur()
  const { openPage, openNote } = useUIStore.getState()
  try {
    const { folder } = await commands.getNotesState()
    if (folder === null) return openPage('notes')
    const path = unwrapResult(await afterTyping(() => commands.openDailyNote()))
    openNote(path, 'text')
  } catch (error) {
    toast.error(errorText(error))
  }
}

/** Makes a note in `folder` and opens it with its name ready to type. */
export async function startNote(folder: string): Promise<void> {
  const { openPage, openNote } = useUIStore.getState()
  try {
    const state = await commands.getNotesState()
    if (state.folder === null) return openPage('notes')
    openNote(await createNote(folder), 'title')
  } catch (error) {
    toast.error(errorText(error))
  }
}

/** Opens what was open last in the folder now in use, if nothing is. */
export async function showLastNotes(): Promise<void> {
  const { lastNote, openNotes } = await commands.getNotesState()
  const { notePath, setNotePath, setNotePaths } = useUIStore.getState()
  if (notePath !== null || lastNote === null) return
  // A note deleted since is in neither. A path twice would be two editors.
  const paths = [...new Set(openNotes)]
  if (paths.includes(lastNote)) setNotePaths(paths, lastNote)
  else setNotePath(lastNote)
}

/** Tells Rust what is open, for the next start. Returns what ends it. */
export function keepOpenNotes(): () => void {
  let told = ''
  const tell = ({ noteRow, notePath }: UI) => {
    const open = notesIn(noteRow)
    const all = JSON.stringify([open, notePath])
    if (notePath === null || all === told) return
    told = all
    void commands.setOpenNotes(open, notePath)
  }
  tell(useUIStore.getState())
  return useUIStore.subscribe(tell)
}
