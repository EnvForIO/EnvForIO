/**
 * Notes from templates, and the notes of runs, papers and ideas. Rust fills
 * them in and writes them (`service/note_templates`); a note that is there is
 * opened as it is.
 */
import {
  keepPreviousData,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { goBack } from '@/lib/history/history'
import { folderOf, noteName } from '@/lib/note-path'
import { notice } from '@/lib/notice'
import {
  commands,
  unwrapResult,
  type LinkTarget,
  type NoteTemplate,
  type TemplatedNote,
  type TemplateKind,
  type WrittenNote,
} from '@/lib/tauri-bindings'
import type { RowThing } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { errorText } from './error-text'
import { afterTyping, deleteNote } from './notes'

// One message about it at a time. Each has an id of its own: sonner would
// take a new one away with the old one of the same id that is just going.
let messages = 0
const messageId = () => `note-template ${messages}`
function dismissMessage(): void {
  toast.dismiss(messageId())
  messages++
}

// Under what `notes.ts` reads again when a note was saved.
const keys = {
  templates: ['notes', 'written', 'templates'] as const,
  about: (about: LinkTarget) => ['notes', 'written', 'about', about] as const,
  draft: (wish: TemplatedNote | null) =>
    ['notes', 'written', 'draft', wish] as const,
  choices: (kind: TemplateKind, search: string) =>
    ['template-choices', kind, search] as const,
}

export const useNoteTemplates = () =>
  useQuery({
    queryKey: keys.templates,
    queryFn: async () => unwrapResult(await commands.listNoteTemplates()),
  })

/** The path of the note about a run, a paper or an idea; null: none yet. */
export const useNoteAbout = (about: LinkTarget) =>
  useQuery({
    queryKey: keys.about(about),
    queryFn: async () => unwrapResult(await commands.findNoteAbout(about)),
  })

/** How the note would be; keeps the last one while typing. */
export const useNoteDraft = (wish: TemplatedNote) =>
  useQuery({
    queryKey: keys.draft(wish),
    queryFn: async () => unwrapResult(await commands.draftTemplatedNote(wish)),
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 10_000, // one entry per letter typed
    retry: false,
  })

/** What a template can be filled from. */
export const useTemplateChoices = (
  kind: TemplateKind,
  search: string,
  enabled: boolean
) =>
  useQuery({
    queryKey: keys.choices(kind, search.trim()),
    queryFn: async () =>
      unwrapResult(await commands.listTemplateChoices(kind, search)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 10_000,
  })

/** Puts EnvForIO's own templates into the notes folder. */
export const writeFirstTemplates = async () =>
  unwrapResult(await afterTyping(() => commands.writeFirstTemplates()))

// ---------------------------------------------------------------------------
// Writing

/** Undo: the note goes to the recycle bin, and one is back where one was. */
async function takeBack(path: string): Promise<void> {
  try {
    await deleteNote(path)
    const isInUse = () => useUIStore.getState().notePath === path
    if (useUIStore.getState().page === 'notes' && isInUse()) await goBack()
    const ui = useUIStore.getState()
    ui.dropNotes(path)
    // Without its note the card alone is nothing to come back to.
    if (useUIStore.getState().notePath === null) ui.setNotePath(null)
    toast(i18n.t('notes.deleted', { name: noteName(path) }))
  } catch (error) {
    toast.error(errorText(error))
  }
}

/** Shows a note just asked for, beside `from` where it was asked for there. */
function show(note: WrittenNote, from: RowThing | null): void {
  const { openNote, openNoteOf } = useUIStore.getState()
  const focus = note.after === null ? undefined : { after: note.after }
  if (from === null) openNote(note.path, focus)
  else openNoteOf(from, note.path, focus)
  if (!note.isNew) return
  const folder = folderOf(note.path)
  const { template } = note
  notice(
    folder === ''
      ? i18n.t('templates.made', { template })
      : i18n.t('templates.madeIn', { template, folder }),
    {
      id: messageId(),
      action: {
        label: i18n.t('undo.undo'),
        onClick: () => void takeBack(note.path),
      },
    }
  )
}

/** Makes the note, or opens the one that is there. False: it failed, and the
 *  user was told why. EnvForIO's own templates are written with the first
 *  note made from one. */
export async function createFromTemplate(
  { isFirst }: NoteTemplate,
  wish: TemplatedNote
): Promise<boolean> {
  dismissMessage()
  try {
    if (isFirst) await writeFirstTemplates()
    const made = await afterTyping(() => commands.createTemplatedNote(wish))
    show(unwrapResult(made), null)
    return true
  } catch (error) {
    toast.error(errorText(error))
    return false
  }
}

async function addNews(about: LinkTarget): Promise<void> {
  try {
    unwrapResult(await afterTyping(() => commands.addResultToNote(about)))
    toast(i18n.t('templates.added'))
  } catch (error) {
    toast.error(errorText(error))
  }
}

const LONGEST_WAIT = 2000 // ms

/** The field one just left is being saved, and its words belong in the note. */
async function afterSaving(client: QueryClient): Promise<void> {
  const until = Date.now() + LONGEST_WAIT
  while (client.isMutating() > 0 && Date.now() < until)
    await new Promise(done => setTimeout(done, 20))
}

/** Opens the note about a run, a paper or an idea, written if there is none. */
export async function openNoteAbout(
  client: QueryClient,
  about: LinkTarget
): Promise<void> {
  dismissMessage()
  try {
    const { folder } = await commands.getNotesState()
    if (folder === null) {
      useUIStore.getState().openPage('notes')
      notice(i18n.t('templates.noFolder'), {
        id: messageId(),
        description: i18n.t('templates.noFolderHint'),
      })
      return
    }
    await afterSaving(client)
    const note = unwrapResult(
      await afterTyping(() => commands.writeNoteAbout(about))
    )
    client.setQueryData(keys.about(about), note.path)
    show(note, thingOf(about))
    if (note.hasNews)
      notice(i18n.t('templates.news'), {
        id: messageId(),
        action: {
          label: i18n.t('templates.addNews'),
          onClick: () => void addNews(about),
        },
      })
  } catch (error) {
    toast.error(errorText(error))
  }
}

/** Its card in the row; one only in Zotero has none. */
function thingOf(about: LinkTarget): RowThing | null {
  switch (about.type) {
    case 'Run':
      return { kind: 'run', id: about.id }
    case 'Paper':
      return { kind: 'paper', id: about.id }
    case 'Idea':
      return { kind: 'idea', id: about.id }
    default:
      return null
  }
}
