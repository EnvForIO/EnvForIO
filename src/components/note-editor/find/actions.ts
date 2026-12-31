/** Looking, going from one to the next, and replacing. */
import { isolateHistory, undo } from '@codemirror/commands'
import { type EditorState, EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { staysFolded } from '../folding/folds'
import { isReadyToChange } from '../markdown/reading'
import { showFound } from '../preview/active'
import { keepLast } from '../table/kept'
import type { Query, Range } from './pattern'
import { replaceable, sourceAround } from './source'
import {
  finding,
  firstFrom,
  goBehind,
  goTo,
  hitsOf,
  lastQuery,
  look,
  stopLooking,
} from './state'

const LONGEST = 200 // characters of a selection to look for

export const findingOf = (view: EditorView) => view.state.field(finding)

/** Where the reader is: at the cursor, or at the top when that is away. */
function readerAt(view: EditorView): number {
  const { from } = view.state.selection.main
  const { scrollTop, clientHeight } = view.scrollDOM
  const { top, bottom } = view.lineBlockAt(from)
  const isSeen = bottom > scrollTop && top < scrollTop + clientHeight
  return isSeen ? from : view.lineBlockAtHeight(scrollTop + 8).from
}

/** Brings one in sight, and opens what hides it. */
function show(view: EditorView, hit: Range | undefined, select = false): void {
  if (!hit) return view.dispatch({ effects: showFound.of(null) })
  const source = sourceAround(view.state, hit)
  const box = view.scrollDOM.getBoundingClientRect()
  const at = view.coordsAtPos(hit.from)
  // Under the field that covers the top, it is not seen either.
  const top = Math.max(box.top, 0) + 100
  const bottom = Math.min(box.bottom, window.innerHeight) - 40
  const isSeen = at !== null && at.top > top && at.bottom < bottom
  view.dispatch({
    selection: select ? { anchor: hit.from, head: hit.to } : undefined,
    effects: [
      showFound.of(source && hit),
      EditorView.scrollIntoView(EditorSelection.range(hit.from, hit.to), {
        y: isSeen ? 'nearest' : 'center',
      }),
    ],
  })
}

const showNow = (view: EditorView, select = false): void => {
  const { hits, at } = findingOf(view)
  show(view, hits[at], select)
}

/** Another text or another way to look for it. */
export function change(view: EditorView, part: Partial<Query>, from?: number) {
  const { query, hits, at } = findingOf(view)
  view.dispatch({
    effects: look.of({
      query: { ...query, ...part },
      from: from ?? hits[at]?.from ?? readerAt(view),
    }),
  })
  showNow(view)
}

/** What is selected, if one would look for that. */
function selected({ selection, doc }: EditorState): string | null {
  const { from, to } = selection.main
  if (from === to || to - from > LONGEST) return null
  const text = doc.sliceString(from, to)
  return text.includes('\n') ? null : text
}

export function open(view: EditorView): void {
  const { isOpen, query } = findingOf(view)
  const text = selected(view.state)
  const from = readerAt(view)
  if (text !== null) change(view, { ...lastQuery(), text }, from)
  else if (!isOpen) change(view, query.text === '' ? lastQuery() : query, from)
}

/** For a note opened from a search: its words, if they stand here so; else
 *  the longest of them that does. Nothing opens for none. */
export function openWith(view: EditorView, search: string): void {
  const words = search.trim().split(/\s+/)
  const longest = [...words].sort((a, b) => b.length - a.length)
  const query = { ...lastQuery(), isCase: false, isWhole: false }
  const text = [search.trim(), ...longest].find(
    text => text !== '' && hitsOf(view.state, { ...query, text }).length > 0
  )
  if (text !== undefined) change(view, { ...query, text }, 0)
}

/** The number of the hit before or after a place in the text. */
function beside(hits: readonly Range[], pos: number, by: 1 | -1): number {
  const next = firstFrom(hits, pos)
  if (by === 1) return next
  const isBehind = (hits[next]?.from ?? 0) >= pos
  return isBehind && next > 0 ? next - 1 : hits.length - 1
}

/** To the next one, also with the field closed; false without a text. */
export function step(view: EditorView, by: 1 | -1): boolean {
  const { isOpen, query, hits, at, start } = findingOf(view)
  if (isOpen) {
    if (hits.length === 0) return query.text !== ''
    const next =
      start === null
        ? (at + by + hits.length) % hits.length
        : beside(hits, start, by)
    view.dispatch({ effects: goTo.of(next) })
    showNow(view, view.hasFocus)
    return true
  }
  const last = query.text === '' ? lastQuery() : query
  if (last.text === '') return false
  const all = hitsOf(view.state, last)
  if (all.length === 0) {
    toast(i18n.t('find.none', { text: last.text }))
    return true
  }
  const { from, to } = view.state.selection.main
  const next = all[beside(all, by === 1 ? to : from, by)]
  if (next) {
    show(view, next, true)
    view.dispatch({ effects: showFound.of(null) })
  }
  return true
}

/** The cursor goes on where the search has led to. */
export function close(view: EditorView): void {
  const { hits, at, start } = findingOf(view)
  const hit = start === null && !view.hasFocus ? hits[at] : undefined
  view.dispatch({
    selection: hit && { anchor: hit.from, head: hit.to },
    effects: [stopLooking.of(null), showFound.of(null)],
  })
  view.focus()
}

// ---------------------------------------------------------------------------

const replaced = {
  userEvent: 'input.replace',
  annotations: isolateHistory.of('full'),
}

/** The one shown now, whatever it is a part of; then on to the next. False
 *  when nothing was replaced. */
export function replaceOne(view: EditorView, insert: string): boolean {
  if (!isReadyToChange(view)) return false // the hit may be in a table
  const { hits, at } = findingOf(view)
  const hit = hits[at]
  if (!hit) return false
  const { from, to } = hit
  const changes = view.state.changes({ from, to, insert })
  view.dispatch({ changes, ...replaced })
  // In a table more can have changed than that: a bar gets a backslash.
  const behind = view.state.doc.lineAt(Math.min(from, view.state.doc.length))
  const rest = view.state.sliceDoc(from, behind.to)
  const length = rest.startsWith(insert)
    ? insert.length
    : insert.replaceAll('|', String.raw`\|`).length
  view.dispatch({ effects: goBehind.of(from + length) })
  showNow(view)
  return true
}

/** All but names that lead somewhere and commands of formulas, as one step for Undo. False when nothing
 *  was replaced. */
export function replaceAll(view: EditorView, insert: string): boolean {
  if (!isReadyToChange(view)) return false
  const { state } = view
  const { hits, query } = findingOf(view)
  const { free, left } = replaceable(state, hits, query.text)
  const others = left > 0 ? i18n.t('find.left', { count: left }) : undefined
  const changes = free
    .filter(({ from, to }) => state.sliceDoc(from, to) !== insert)
    .map(({ from, to }) => ({ from, to, insert }))
  if (changes.length === 0) {
    toast(i18n.t('find.nothingReplaced'), { description: others })
    return false
  }
  view.dispatch({
    changes,
    effects: showFound.of(null),
    userEvent: 'input.replace',
    annotations: [isolateHistory.of('full'), staysFolded.of(true)],
  })
  const isLast = keepLast(view)
  toast(i18n.t('find.replaced', { count: changes.length }), {
    description: others,
    action: {
      label: i18n.t('undo.undo'),
      onClick: () => {
        if (!isLast()) return void toast(i18n.t('noteTable.undoLater'))
        undo(view)
      },
    },
  })
  return true
}
