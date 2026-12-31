/**
 * The versions of notes: the only place the frontend calls their commands.
 *
 * Restoring puts the old text into the editor as if it was typed there, so it
 * is saved by the same rules, merged with what another program wrote, and
 * taken back by Ctrl+Z. The text of now becomes a version before that.
 */
import { useEffect, useEffectEvent } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { useInvalidateOn } from '@/hooks/useInvalidateOn'
import { commands, unwrapResult, type CompareWith } from '@/lib/tauri-bindings'
import { saidText } from './error-text'
import { afterTyping, editorAt } from './notes'

const KEYS = {
  all: ['note-history'] as const,
  list: (path: string) => ['note-history', 'list', path] as const,
  version: (id: number, compare: CompareWith, now: string) =>
    ['note-history', 'version', id, compare, now] as const,
  kept: ['note-history', 'kept'] as const,
}

/** What a note has now: in its editor, else what is typed or in its file. */
export async function textNow(path: string): Promise<string> {
  const editor = editorAt(path)
  if (editor) return editor.text()
  const open = await afterTyping(() => commands.openNote(path, null))
  return unwrapResult(open).text
}

/** The versions of a note, and the text it has now. */
export function useNoteVersions(path: string) {
  useInvalidateOn('note-versions-changed', KEYS.all)
  useInvalidateOn('note-saved', KEYS.all)
  useInvalidateOn('notes-changed', KEYS.all)
  return useQuery({
    queryKey: KEYS.list(path),
    queryFn: async () => {
      const text = await textNow(path)
      const listed = unwrapResult(await commands.listNoteVersions(path, text))
      return { ...listed, text }
    },
    placeholderData: keepPreviousData, // while a rename gives it a new path
    staleTime: 0,
    gcTime: 0, // holds the text of a note
    retry: false,
  })
}

export const useNoteVersion = (
  id: number | null,
  compare: CompareWith,
  now: string
) =>
  useQuery({
    // What it changed then does not depend on the text of now.
    queryKey: KEYS.version(id ?? 0, compare, compare === 'Now' ? now : ''),
    queryFn: async () =>
      unwrapResult(await commands.getNoteVersion(id ?? 0, compare, now)),
    enabled: id !== null,
    placeholderData: keepPreviousData,
    gcTime: 60_000,
    retry: false,
  })

/** What it takes to take a restored version back. */
export interface Restored {
  note: number // its number in the history, which stays when it is renamed
  before: string
  restored: string
}

/** Puts `text` in the note at `path`, whose text of now is kept first. */
export async function restoreText(
  path: string,
  text: string
): Promise<Restored | null> {
  // Again when something changed the text while it was being kept.
  for (;;) {
    const before = await textNow(path)
    if (before === text) return null
    const note = unwrapResult(await commands.keepNoteVersion(path, before))
    if (note === null) throw new Error('A note without a history')
    const editor = editorAt(path)
    if (editor && editor.text() !== before) continue
    // Without an editor (the page was left meanwhile) Rust does the same.
    if (!editor?.put(text))
      unwrapResult(await commands.putNoteText(note, text, before))
    return { note, before, restored: text }
  }
}

/** The Undo of the message, also when the note was renamed or left. */
export async function takeBack({ note, before, restored }: Restored) {
  const path = unwrapResult(await commands.findVersionedNote(note))
  const editor = editorAt(path)
  // What was typed since is no longer in the note, but in its history.
  if (editor && editor.text() !== restored)
    unwrapResult(await commands.keepNoteVersion(path, editor.text()))
  if (!editor?.put(before))
    unwrapResult(await commands.putNoteText(note, before, restored))
}

// ---------------------------------------------------------------------------
// For Settings, Backups

export function useKeptVersions() {
  useInvalidateOn('note-versions-changed', KEYS.all)
  return useQuery({
    queryKey: KEYS.kept,
    queryFn: async () => ({
      size: unwrapResult(await commands.getNoteHistorySize()),
      deleted: unwrapResult(await commands.listDeletedNotes()),
    }),
    staleTime: 0,
    retry: false,
  })
}

function useChange<T, R>(run: (given: T) => Promise<R>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEYS.all }),
  })
}

/** Whether versions are made from now on. */
export const useTurnVersions = () =>
  useChange(async (on: boolean) =>
    unwrapResult(await commands.turnNoteHistory(on))
  )

export const useDeleteVersions = () =>
  useChange(async () => unwrapResult(await commands.deleteNoteHistory()))

/** Resolves to the path of the note, which is there again. */
export const useBringBackNote = () =>
  useChange(async (id: number) =>
    unwrapResult(await commands.bringBackNote(id))
  )

/** Says once when versions cannot be kept, or the history began anew. Call
 *  once, in the main window. */
export function useNoteHistoryTrouble(): void {
  const { t } = useTranslation()
  const ask = useEffectEvent(async () => {
    const trouble = await commands.takeNoteHistoryTrouble()
    if (trouble === null) return
    if (trouble.type === 'BeganAnew') toast(t('noteHistory.beganAnew'))
    else toast(t('noteHistory.notKept', { why: saidText(trouble.why) }))
  })
  useEffect(() => {
    void ask() // it may have come before this window
    const stop = listen('note-history-trouble', () => void ask())
    return () => void stop.then(s => s())
  }, [])
}
