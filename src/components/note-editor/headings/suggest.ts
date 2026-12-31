/**
 * `[[Name#`: typing `#` while notes are offered goes straight on to the
 * headings of the one picked. The page has them (`suggestLinks`), also those
 * of a note with text that is not saved yet.
 */
import {
  completionStatus,
  currentCompletions,
  selectedCompletion,
  type Completion,
} from '@codemirror/autocomplete'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import i18n from '@/i18n/config'
import type { LinkSuggestion } from '../host'

/** What is offered for a link, with what the page said of it. */
export type Suggested = Completion & {
  link?: LinkSuggestion
  /** Steps to the right, for a heading below others. */
  depth?: number
}

const linkOf = (option: Completion | null) => (option as Suggested | null)?.link

const same = (a: string, b: string) =>
  a.trim().toLowerCase().normalize('NFC') ===
  b.trim().toLowerCase().normalize('NFC')

/** Whether the list has notes: then its foot says what `#` does. */
export const offersNotes = (state: EditorState): boolean =>
  linkOf(currentCompletions(state)[0] ?? null)?.kind === 'note'

export const onToHeadings = EditorView.inputHandler.of(
  (view, from, to, text) => {
    const { state } = view
    if (text !== '#' || from !== to || completionStatus(state) !== 'active')
      return false
    const picked = linkOf(selectedCompletion(state))
    if (picked?.kind !== 'note') return false
    const line = state.doc.lineAt(from)
    const before = line.text.slice(0, from - line.from)
    const typed = /(?:\[\[|【【)([^[\]【】\n|#]+)$/.exec(before)?.[1]
    // `[[#` is a heading of this note, and a name typed to its end is meant.
    if (!typed?.trim()) return false
    const isName = currentCompletions(state).some(option =>
      same(option.label, typed)
    )
    if (isName) return false
    const insert = `[[${picked.insert}#`
    const start = from - typed.length - 2
    view.dispatch({
      changes: { from: start, to, insert },
      selection: { anchor: start + insert.length },
      userEvent: 'input.type',
    })
    return true
  }
)

/** For the foot of the list, which is drawn by CSS. */
export const headingHint = EditorView.editorAttributes.of(() => ({
  style: `--note-heading-hint: ${JSON.stringify(i18n.t('links.typeHash'))}`,
}))
