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
  type DrawnDiagram,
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

// ---------------------------------------------------------------------------
// Diagrams, which LaTeX wants as pictures

/** Those of `text` that could be drawn; the others stay as their code. */
export interface Drawings {
  text: string
  drawn: DrawnDiagram[]
}

async function draw(text: string): Promise<Drawings> {
  const sources = await commands.listNoteDiagrams(text)
  const drawn: DrawnDiagram[] = []
  if (sources.length > 0) {
    // What draws is only loaded for a note that has one.
    const { printOf } = await import('@/components/note-editor/diagrams/print')
    // One after the other, as the pictures are large.
    for (const source of sources) {
      const print = await printOf(source)
      if (print) drawn.push({ source, ...print })
    }
  }
  return { text, drawn }
}

/** Undefined while they are being drawn. Markdown needs none. */
export function useDrawings(text: string, isLatex: boolean) {
  const { data, error } = useQuery({
    queryKey: [KEY, 'drawings', text] as const,
    queryFn: () => draw(text),
    enabled: isLatex,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  return { drawings: isLatex ? data : { text, drawn: [] }, error }
}

/** Without `drawings` it waits for them. */
export const useExportPreview = (
  path: string,
  text: string,
  choices: ExportChoices,
  drawings: Drawings | undefined
) =>
  useQuery({
    queryKey: [KEY, 'preview', path, text, choices] as const,
    queryFn: async () => {
      // Which there are is enough; the pictures stay here.
      const known = (drawings?.drawn ?? []).map(drawing => ({
        ...drawing,
        png: null,
      }))
      const preview = commands.previewNoteExport(path, text, choices, known)
      return unwrapResult(await preview)
    },
    enabled: drawings !== undefined,
    placeholderData: keepPreviousData, // so nothing jumps between two formats
    staleTime: 0, // files come and go
    gcTime: 0,
    retry: false,
  })

/** Writes the note as it is at this moment; the paths of the files. */
export async function exportNote(
  path: string,
  choices: ExportChoices,
  drawings: Drawings
) {
  const text = await textNow(path)
  const isSame = text === drawings.text || choices.format !== 'Latex'
  const { drawn } = isSame ? drawings : await draw(text)
  return unwrapResult(await commands.exportNote(path, text, choices, drawn))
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
