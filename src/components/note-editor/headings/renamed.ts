/**
 * Notices that headings were changed here, and tells the page once the cursor
 * has left that line or the note: links go by the words of a heading. At once
 * when there is no line that one is still writing in, as after Replace all or
 * Undo. What another program changes is not told.
 *
 * While one types only the changes are kept; the note is read when it is over.
 */
import {
  type ChangeDesc,
  type EditorState,
  MapMode,
  type Text,
  Transaction,
} from '@codemirror/state'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { HeadingChange } from '@/lib/tauri-bindings'
import { host } from '../host'
import { whenRead } from '../markdown/reading'
import { type HeadingAt, headingsOf } from './find'
import { pairUp, type Pairs } from './pairs'

/** A heading, maybe in a list or a quote. */
const HEADING = /^[ \t>*+\-\d.)]*#{1,6}(?=\s|$)/m

interface Stay {
  before: EditorState
  changes: ChangeDesc // since then
  at: number // where the last heading was changed, as it is now
}

const names = (all: readonly HeadingAt[]) =>
  all.map(({ level, words }) => ({ level, words }))

/** What was done to the headings, in the note then and now; both have to be
 *  read (`whenRead`), or a heading would seem to be gone or another. */
export function changeOf(
  { before, changes }: Stay,
  now: EditorState
): HeadingChange {
  const [old, fresh] = [headingsOf(before), headingsOf(now)]
  const lineAt = (pos: number) => now.doc.lineAt(pos).from
  const byLine = new Map(fresh.map((h, i) => [lineAt(h.from), i]))
  const taken = new Set<number>()
  const pairs: Pairs = old.map(({ from }) => {
    // Behind the first `#`: only what takes that away takes the heading.
    const at = changes.mapPos(from + 1, -1, MapMode.TrackDel)
    const is = at === null ? undefined : byLine.get(lineAt(at))
    if (is === undefined || taken.has(is)) return null
    taken.add(is)
    return is
  })
  // Text that was put in place of whole headings has them in their order.
  changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    const those = old.flatMap(({ from, to }, i) =>
      pairs[i] === null && from <= toA && to >= fromA ? [i] : []
    )
    const these = fresh.flatMap(({ from, to }, i) =>
      !taken.has(i) && from <= toB && to >= fromB ? [i] : []
    )
    if (those.length === 0 || these.length === 0) return
    const pick = (all: readonly HeadingAt[], some: number[]) =>
      all.filter((_, i) => some.includes(i))
    pairUp(pick(old, those), pick(fresh, these)).forEach((is, n) => {
      const [was, now] = [those[n], is === null ? undefined : these[is]]
      if (was === undefined || now === undefined) return
      pairs[was] = now
      taken.add(now)
    })
  })
  return { before: names(old), after: names(fresh), now: pairs }
}

/** Where a change here is in a heading, or takes or brings one; how many
 *  places it has says whether somebody types. */
function headingIn(tr: Transaction): { at: number; isTyping: boolean } | null {
  const lines = (doc: Text, from: number, to: number) =>
    doc.sliceString(doc.lineAt(from).from, doc.lineAt(to).to)
  let at: number | null = null
  let places = 0
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    places++
    const isIn =
      HEADING.test(lines(tr.startState.doc, fromA, toA)) ||
      HEADING.test(lines(tr.newDoc, fromB, toB))
    if (isIn) at = toB
  })
  if (at === null) return null
  const isBack = tr.isUserEvent('undo') || tr.isUserEvent('redo')
  return { at, isTyping: places === 1 && !isBack }
}

class Watcher {
  private stay: Stay | null = null
  private state: EditorState

  constructor(view: EditorView) {
    this.state = view.state
  }

  update(update: ViewUpdate): void {
    const { state, view } = update
    this.state = state
    let isTyping = true
    for (const tr of update.transactions) {
      if (!tr.docChanged) continue
      if (tr.annotation(Transaction.remote)) {
        this.stay &&= movedOn(this.stay, tr)
        continue
      }
      const heading = headingIn(tr)
      if (this.stay) {
        this.stay.changes = this.stay.changes.composeDesc(tr.changes)
        this.stay.at = heading?.at ?? tr.changes.mapPos(this.stay.at, -1)
      } else if (heading) {
        const { startState: before, changes } = tr
        this.stay = { before, changes: changes.desc, at: heading.at }
      }
      if (heading) isTyping = heading.isTyping
    }
    if (!this.stay) return
    const { from, to } = state.doc.lineAt(this.stay.at)
    const { head } = state.selection.main
    // Another window in front is no reason: one comes back to the same line.
    const isLeft =
      update.focusChanged &&
      !view.hasFocus &&
      view.root.activeElement !== view.contentDOM
    if (!isTyping || isLeft || head < from || head > to) this.finish()
  }

  destroy(): void {
    this.finish()
  }

  private finish(): void {
    const { stay, state } = this
    this.stay = null
    if (!stay || !host(state).onHeadingChanged) return
    // After what made the cursor leave: a key goes on typing.
    setTimeout(() =>
      whenRead([stay.before, state], () =>
        host(state).onHeadingChanged?.(changeOf(stay, state))
      )
    )
  }
}

/** As if another program had made its change before one began here. */
function movedOn(stay: Stay, { changes }: Transaction): Stay {
  const earlier = changes.map(stay.changes.invertedDesc)
  return {
    before: stay.before.update({ changes: earlier, filter: false }).state,
    changes: stay.changes.mapDesc(earlier),
    at: changes.mapPos(stay.at, -1),
  }
}

export const headingChanges = ViewPlugin.fromClass(Watcher)
