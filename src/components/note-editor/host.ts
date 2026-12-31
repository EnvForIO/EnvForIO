/**
 * What the page around the editor provides (`NoteEditorProps`), and how the
 * CodeMirror extensions reach it. They read it through a facet holding a
 * getter, so a new callback from React never has to rebuild the editor.
 */
import { Facet, type EditorState } from '@codemirror/state'
import type { ReactNode } from 'react'
import type { Watching } from './watched'
import type { HeadingChange, PropertyUse, TagUse } from '@/lib/tauri-bindings'

export interface LinkSuggestion {
  label: string
  /** What tells it from others with the same label. */
  about?: string
  /** Goes between the brackets: [[insert]]. */
  insert: string
  kind: 'note' | 'paper' | 'idea' | 'project' | 'run' | 'heading'
  /** Of a heading, from 1. */
  level?: number
}

export interface OutsideChange {
  id: number
  from: string
  text: string
}

export interface LinkOpening {
  /** With Ctrl, or by the menu: in place of this text. */
  inPlace: boolean
  /** The link as it was drawn when it was clicked. */
  element?: HTMLElement
}

export interface OutlineHeading {
  /** Tells it from others with the same words. */
  key: string
  text: string
  depth: number // 0 for the highest there is
  todos: number // open ones before the next heading
  isAway: boolean // in a folded section
}

export interface NoteOutline {
  /** Without the title. Empty for fewer than two. */
  headings: readonly OutlineHeading[]
  /** The one the reader is at. */
  here: string | null
  canFold: boolean // some section is open
}

export interface WordCount {
  all: number
  selected: number
}

/** What the page can ask of an editor that is there. */
export interface EditorHandle {
  /** Runs `change`, which gives the text another width. What the reader looks
   *  at stays at its height: `link` if it is in this text, else the first
   *  line in sight. */
  keepInSight(change: () => void, link: HTMLElement | null): void
  /** `toWrite`: with the cursor; else only so that the keys scroll. */
  focus(toWrite: boolean): void
  outline?: Watching<NoteOutline> | undefined
  /** False when there is no such heading any more. */
  goToSection?(key: string): boolean
  linkToSection?(key: string): string | null
  foldAll?(on: boolean): void
  words?: Watching<WordCount | null> | undefined
  find?(replaces: boolean): void
  findNext?(by: 1 | -1): void
}

/** A `{{name}}` of a template, filled in when a note is made from it. */
export interface TemplateField {
  name: string
  about: string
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
  openLink(target: string, how: LinkOpening): void
  /** Links open beside this text, and can be asked to open in its place. */
  opensBeside?: boolean
  /** What the card on a link shows. It must only look: open nothing, make
   *  no note. Without it there is no card. */
  previewLink?(target: string): ReactNode
  /** Stores the image and returns the path to write into the note. Without
   *  it the text takes no pictures. */
  saveImage?(file: File): Promise<string>
  /** Turns a path written in a note into an address an <img> can load. */
  imageUrl(path: string): string
  autoFocus?: boolean
  /** Come back to where the reader was in this note. Only where the editor
   *  is the page: as a part of one it would scroll that page, too. */
  keepsPlace?: boolean
  /** Start with the cursor after this text, in sight; at the end when it is
   *  not there any more. Goes before the place the reader was at last. */
  startAfter?: string | null
  /** Words that were searched for among the notes: shown where they stand
   *  here. A new object asks again. */
  find?: { text: string } | null
  /** Bring this heading into sight, `written` as in a link. Another object
   *  asks again. Then `onHeadingShown` says whether there is one. */
  heading?: { written: string } | null
  onHeadingShown?(written: string, isThere: boolean): void
  /** The user has changed the words of a heading, and has left it. */
  onHeadingChanged?(change: HeadingChange): void
  /** Which day it is, where to-dos with a day come into My Day. */
  today?: string
  /** Called when the text is drawn. */
  onReady?(handle: EditorHandle): void
  /** Shown while there is no text; read once per `noteKey`. */
  placeholder?: string
  /** Shows the notes with this tag. Without it `#tag` is text. */
  openTag?(name: string): void
  /** The tags of all notes, the most used first. */
  tagsInUse?(): Promise<TagUse[]>
  /** The properties at the top show as rows, and these are offered. Without
   *  it they are text. */
  properties?: { inUse(): Promise<PropertyUse[]> }
  /** This note is a template with these fields. */
  fields?: TemplateField[] | undefined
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
