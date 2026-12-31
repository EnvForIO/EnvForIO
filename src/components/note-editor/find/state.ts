/**
 * What is looked for in this note, all places that have it, and the one shown
 * now. The text is searched anew with each change of it, whoever made it, and
 * the one shown stays the one shown as long as it is there.
 */
import {
  type EditorState,
  StateEffect,
  StateField,
  type Transaction,
} from '@codemirror/state'
import { tablesOf } from '../table/tables'
import { findIn, type Query, type Range } from './pattern'
import { withoutBars } from './source'

export interface Finding {
  isOpen: boolean
  query: Query
  hits: readonly Range[]
  at: number // in `hits`; -1 while there is none
  /** Where the next step begins when the cursor was moved since. */
  start: number | null
}

/** `from`: the first hit from here on is shown. */
export const look = StateEffect.define<{ query: Query; from: number }>({
  map: ({ query, from }, changes) => ({ query, from: changes.mapPos(from) }),
})
export const goTo = StateEffect.define<number>() // the number of a hit
/** After a hit was replaced: the first one behind it. */
export const goBehind = StateEffect.define<number>()
export const stopLooking = StateEffect.define<null>()

const NOTHING: Query = { text: '', isCase: false, isWhole: false }

/** In the notes of a day one looks for the same: a new one starts with it. */
let last = NOTHING
export const lastQuery = (): Query => last

export const hitsOf = (state: EditorState, query: Query): readonly Range[] =>
  withoutBars(state, findIn(state.doc.toString(), query))

const firstFrom = (hits: readonly Range[], pos: number): number => {
  if (hits.length === 0) return -1
  let low = 0
  let high = hits.length
  while (low < high) {
    const middle = (low + high) >> 1
    if ((hits[middle]?.from ?? 0) < pos) low = middle + 1
    else high = middle
  }
  return low < hits.length ? low : 0 // from the top again
}
export { firstFrom }

function update(value: Finding, tr: Transaction): Finding {
  let next = value
  if (value.isOpen) {
    const { state, startState, changes } = tr
    // A table shown as Markdown has bars to be found.
    const isOther = tr.docChanged || tablesOf(state) !== tablesOf(startState)
    const shown = value.hits[value.at]
    if (isOther) {
      const hits = hitsOf(state, value.query)
      const pos = shown ? changes.mapPos(shown.from, 1) : 0
      const start = value.start === null ? null : changes.mapPos(value.start)
      next = { ...value, hits, at: firstFrom(hits, pos), start }
    }
    const isOwn = ['select', 'input', 'delete'].some(e => tr.isUserEvent(e))
    if (tr.selection && isOwn && !tr.isUserEvent('input.replace'))
      next = { ...next, start: state.selection.main.head }
  }
  for (const effect of tr.effects) {
    if (effect.is(look)) {
      const { query, from } = effect.value
      last = query
      const hits = hitsOf(tr.state, query)
      const at = firstFrom(hits, from)
      next = { isOpen: true, query, hits, at, start: null }
    } else if (effect.is(goTo))
      next = { ...next, at: effect.value, start: null }
    else if (effect.is(goBehind))
      next = { ...next, at: firstFrom(next.hits, effect.value), start: null }
    else if (effect.is(stopLooking))
      next = { ...next, isOpen: false, hits: [], at: -1, start: null }
  }
  return next
}

export const finding = StateField.define<Finding>({
  create: () => ({
    isOpen: false,
    query: NOTHING,
    hits: [],
    at: -1,
    start: null,
  }),
  update,
})
