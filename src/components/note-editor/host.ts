/**
 * What the page around the editor provides (`NoteEditorProps`), and how the
 * CodeMirror extensions reach it. They read it through a facet holding a
 * getter, so a new callback from React never has to rebuild the editor.
 */
import { Facet, type EditorState } from '@codemirror/state'

export interface LinkSuggestion {
  label: string
  /** Goes between the brackets: [[insert]]. */
  insert: string
  kind: 'note' | 'paper' | 'idea' | 'project'
}

export interface OutsideChange {
  id: number
  from: string
  text: string
}

export interface NoteEditorProps {
  /** Which note this is. A new key starts afresh, with its own undo history. */
  noteKey: string
  /** Read once per `noteKey`; later changes to it are ignored. */
  initialText: string
  /**
   * The note was changed outside the editor, for instance in VS Code. With a
   * new `id`, what differs between `from` (the text the page last had from
   * this editor) and `text` is changed in place: the cursor, the scroll
   * position and what was typed since stay.
   */
  outside?: OutsideChange | null
  onChange(text: string): void
  suggestLinks(query: string): Promise<LinkSuggestion[]>
  /** A [[link]] or a relative Markdown link; web links go to the browser. */
  openLink(target: string): void
  /** Stores the image and returns the path to write into the note. */
  saveImage(file: File): Promise<string>
  /** Turns a path written in a note into an address an <img> can load. */
  imageUrl(path: string): string
  autoFocus?: boolean
}

export const hostFacet = Facet.define<
  () => NoteEditorProps,
  () => NoteEditorProps
>({
  combine: ([getter]) =>
    getter ??
    (() => {
      throw new Error('The note editor was started without a host')
    }),
})

export function host(state: EditorState): NoteEditorProps {
  return state.facet(hostFacet)()
}
