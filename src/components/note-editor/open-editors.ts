/**
 * The editors on the page that hold a whole note, by their `noteKey`, for
 * what has to put a text into one from outside (a restored version). No
 * CodeMirror in here, so asking does not load it.
 */
export interface OpenEditor {
  /** The whole text, as `onChange` gives it. */
  text(): string
  /**
   * Puts `text` in place of all there is, as typing would: it is saved, and
   * Ctrl+Z takes it back in one step. False when the editor is gone.
   */
  put(text: string): boolean
  /** Picks this part of the text and brings it in sight. */
  show(from: number, to: number): void
  /** Types `text` at the cursor. */
  insert(text: string): void
  /** Types an `@` at the cursor, for the list of papers. */
  cite(): void
  /** Adds a formula with a number below the line of the cursor. */
  addEquation(): void
  properties?: {
    /** What the text at the top shows as; null when the note has none. */
    shown(): 'rows' | 'text' | null
    add(): void
    showText(on: boolean): void
  }
}

const editors = new Map<string, OpenEditor>()

export const editorOf = (noteKey: string) => editors.get(noteKey)

/** Returns what to call when the editor goes. */
export function addEditor(noteKey: string, editor: OpenEditor): () => void {
  editors.set(noteKey, editor)
  return () => {
    if (editors.get(noteKey) === editor) editors.delete(noteKey)
  }
}
