/**
 * Exporting a note: the only place the frontend calls its commands. Rust
 * makes the file for looking just as for writing, so what the dialog says is
 * what one gets.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { save } from '@tauri-apps/plugin-dialog'
import {
  commands,
  unwrapResult,
  type ExportChoices,
} from '@/lib/tauri-bindings'
import { textNow } from './note-history'

export const EXTENSIONS = {
  Latex: 'tex',
  Markdown: 'md',
} as const

const KEY = 'note-export'

/** What to begin with: the note as it is now, and the choices of last time. */
export const useExportStart = (path: string) =>
  useQuery({
    queryKey: [KEY, 'start', path] as const,
    queryFn: async () => ({
      text: await textNow(path),
      choices: unwrapResult(await commands.startNoteExport(path)),
    }),
    staleTime: Infinity, // of this one opening of the dialog
    gcTime: 0, // holds the text of a note
    refetchOnMount: 'always',
    retry: false,
  })

export const useExportPreview = (
  path: string,
  text: string,
  choices: ExportChoices
) =>
  useQuery({
    queryKey: [KEY, 'preview', path, text, choices] as const,
    queryFn: async () =>
      unwrapResult(await commands.previewNoteExport(path, text, choices)),
    placeholderData: keepPreviousData, // so nothing jumps between two formats
    staleTime: 0, // files come and go
    gcTime: 0,
    retry: false,
  })

/** Writes the note as it is at this moment; the paths of the files. */
export async function exportNote(path: string, choices: ExportChoices) {
  const text = await textNow(path)
  return unwrapResult(await commands.exportNote(path, text, choices))
}

/** Asks where to save. The path without its extension, or null. */
export async function askWhere(choices: ExportChoices): Promise<string | null> {
  const extension = EXTENSIONS[choices.format]
  const path = await save({
    defaultPath: `${choices.to}.${extension}`,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  })
  return path && path.replace(new RegExp(`\\.${extension}$`, 'i'), '')
}

export const openExported = async (file: string, inFolder: boolean) =>
  unwrapResult(await commands.openExportedNote(file, inFolder))
