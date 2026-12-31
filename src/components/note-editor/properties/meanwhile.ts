/**
 * Another program changed a property while somebody wrote in its row. The note
 * has what both wrote wherever it can be told apart; where the words of the
 * person are gone, a message has them. The cursor stays, or goes where the
 * property is now.
 */
import type { Line, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import {
  editAsText,
  entriesOf,
  goToText,
  propertyOf,
  setEntry,
  setValue,
} from './change'
import { stops } from './keys'
import { propertiesOf } from './read'
import { boxOf } from './state'

const LONG = 20_000 // ms: there is something to read and to decide

/** Puts `text` into the note after all; false when it has no place there. */
function use(view: EditorView, name: string, text: string): boolean {
  if (!view.dom.isConnected) return false
  if (propertyOf(view, name)?.kind === 'list')
    setEntry(view, name, Infinity, null, text)
  else setValue(view, name, text)
  const now = propertyOf(view, name)
  return now !== null && entriesOf(now).some(entry => entry.text === text)
}

function tell(
  view: EditorView,
  title: string,
  description: string,
  act: () => boolean
): void {
  if (!view.dom.isConnected) return
  toast(title, {
    description,
    duration: LONG,
    action: {
      label: i18n.t('properties.useIt'),
      // It stays while the words are nowhere else.
      onClick: event => void (act() || event.preventDefault()),
    },
  })
}

/** `mine` was typed and is not in the note any more. */
export function tellMine(view: EditorView, name: string, mine: string): void {
  const isGone = propertyOf(view, name) === null
  tell(
    view,
    i18n.t(
      isGone ? 'properties.removedElsewhere' : 'properties.changedElsewhere',
      { name }
    ),
    i18n.t('properties.youWrote', { text: mine }),
    () => use(view, name, mine)
  )
}

/** `theirs` was written a moment before another value was chosen here. */
export function tellTheirs(view: EditorView, name: string, theirs: string) {
  tell(
    view,
    i18n.t('properties.changedElsewhere', { name }),
    i18n.t('properties.theyWrote', { text: theirs }),
    () => use(view, name, theirs)
  )
}

/** The lines between those of `---`, also when they do not read as properties
 *  any more. */
function* linesOfTop(doc: Text): Generator<Line> {
  if (doc.line(1).text.trimEnd() !== '---') return
  for (let n = 2; n <= doc.lines; n++) {
    const line = doc.line(n)
    if (/^(?:---|\.\.\.)\s*$/.test(line.text)) return
    yield line
  }
}

export const isInTop = (doc: Text, words: string): boolean =>
  [...linesOfTop(doc)].some(({ text }) => text.includes(words))

/** The end of the value of `name` where they are only text. */
function placeOf(doc: Text, name: string): number | null {
  for (const { to, text } of linesOfTop(doc)) {
    const rest = text.startsWith(name) ? text.slice(name.length) : ''
    if (/^\s*:/.test(rest)) return to - (/\s+#.*$/.exec(rest)?.[0].length ?? 0)
  }
  return null
}

/** The control that had the cursor is gone: to where its property is now, and
 *  without one to the row that has come to its place. */
export function regain(view: EditorView, name: string, index: number): void {
  const property = propertyOf(view, name)
  if (property?.kind === 'source') return editAsText(view, name)
  if (property) {
    const rows = [...boxOf(view).querySelectorAll('[data-property]')]
    const row = rows.find(row => row.getAttribute('data-property') === name)
    row?.querySelector<HTMLElement>('[data-stop]')?.focus()
    return
  }
  const { doc } = view.state
  const place = propertiesOf(doc)?.isSure ? null : placeOf(doc, name)
  if (place !== null) {
    view.dispatch({ selection: { anchor: place }, scrollIntoView: true })
    return view.focus()
  }
  const all = stops(view)
  const next = all[Math.min(index, all.length - 1)]
  if (next) next.focus()
  else goToText(view)
}
