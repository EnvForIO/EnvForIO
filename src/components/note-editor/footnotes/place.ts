/**
 * Where a new footnote's text goes: after the last one there is, else at the
 * end of the note. And what goes with it when it is deleted. Pure.
 */
import type { Tree } from '@lezer/common'
import type { EditorState } from '@codemirror/state'
import { noteLanguage } from '../markdown/language'
import type { Footnote } from './find'

/** Code, a formula or a comment that is never closed runs to the end of the
 *  note; a text put after it would become part of it. */
function isLeftOpen(state: EditorState, from: number): boolean {
  const text = `${state.sliceDoc(from)}\n\n[^1]: a`
  const tree = noteLanguage.language.parser.parse(text)
  return tree.topNode.lastChild?.name !== 'Footnote'
}

export interface Place {
  at: number
  before: string
  after: string
}

/** `tree`: of the whole note. Null when it could not be read in time and the
 *  words cannot wait: then at the very end, in the way of nothing. */
export function placeForText(state: EditorState, tree: Tree | null): Place {
  const { doc } = state
  // Only those at the edge of the page: one in a list or quote is part of it.
  const texts = tree?.topNode.getChildren('Footnote') ?? []
  const last = texts.at(-1)
  if (last) {
    const to = last.from + state.sliceDoc(last.from, last.to).trimEnd().length
    const above = last.prevSibling
    const isApart =
      above?.name === 'Footnote' &&
      doc.lineAt(last.from).number - doc.lineAt(above.to).number > 1
    return { at: to, before: isApart ? '\n\n' : '\n', after: '' }
  }
  const end = tree?.topNode.lastChild
  const at = end ? doc.lineAt(end.from).from : null
  if (at !== null && isLeftOpen(state, at)) {
    return { at, before: '', after: '\n\n' }
  }
  const text = doc.toString()
  if (text.trim() === '') return { at: doc.length, before: '', after: '' }
  if (text.endsWith('\n\n')) return { at: doc.length, before: '', after: '\n' }
  if (text.endsWith('\n')) return { at: doc.length, before: '\n', after: '\n' }
  return { at: doc.length, before: '\n\n', after: '' }
}

/** The lines of a footnote's text, with the empty ones it leaves behind. */
export function linesOf(state: EditorState, text: Footnote) {
  const { doc } = state
  const first = doc.lineAt(text.from)
  let last = doc.lineAt(text.to)
  const isBlank = (n: number) =>
    n < 1 || n > doc.lines || doc.line(n).text.trim() === ''
  // Not the start of its line: it is in a list or a quote, whose mark stays.
  if (first.from !== text.from) return { from: text.from, to: text.to }
  if (isBlank(first.number - 1))
    while (last.number < doc.lines && isBlank(last.number + 1))
      last = doc.line(last.number + 1)
  if (last.number < doc.lines) {
    // It kept apart what is above and below, such as two tables: an empty
    // line does so now.
    const isBetween =
      !isBlank(first.number - 1) &&
      !isBlank(last.number + 1) &&
      !/^ {0,3}\[\^/.test(doc.line(last.number + 1).text)
    return { from: first.from, to: isBetween ? last.to : last.to + 1 }
  }
  // The last lines of the note: it ends as it did, with a line end or without.
  let from = first.from
  while (from > 0 && doc.sliceString(from - 1, from) === '\n') from--
  const ending = last.text === '' && last.number > first.number ? 1 : 0
  return { from, to: last.to - (from > 0 ? ending : 0) }
}
