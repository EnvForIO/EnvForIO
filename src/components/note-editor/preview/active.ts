/**
 * What is being edited right now, for the previews: marks and sources show
 * only where a selection touches them. Nothing is active while the editor has
 * no focus, and while the mouse button is down nothing changes, so text does
 * not move under a click or a drag.
 */
import {
  Facet,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from '@codemirror/state'
import { EditorView } from '@codemirror/view'

interface Range {
  from: number
  to: number
}

interface Active {
  focused: boolean
  /** The right-click menu has the focus for a moment. */
  menu: boolean
  pressed: boolean
  /** Where the cursor or a selection is. */
  own: readonly Range[]
  /** What the search shows, also without the focus. */
  found: Range | null
  /** Both. */
  ranges: readonly Range[]
}

const focus = StateEffect.define<boolean>()
const press = StateEffect.define<boolean>()
export const menuOpen = StateEffect.define<boolean>()
/** Opens the source around what was found; null when that is over. */
export const showFound = StateEffect.define<Range | null>()

const active = StateField.define<Active>({
  create: () => ({
    focused: false,
    menu: false,
    pressed: false,
    own: [],
    found: null,
    ranges: [],
  }),
  update(value, tr) {
    let { focused, menu, pressed, own, found } = value
    if (found && tr.docChanged) {
      const from = tr.changes.mapPos(found.from, 1)
      const to = tr.changes.mapPos(found.to, -1)
      found = from < to ? { from, to } : null
    }
    for (const effect of tr.effects) {
      if (effect.is(focus)) focused = effect.value
      if (effect.is(menuOpen)) menu = effect.value
      if (effect.is(press)) pressed = effect.value
      if (effect.is(showFound)) found = effect.value
    }
    const now = focused || menu
    const changed =
      now !== (value.focused || value.menu) || pressed !== value.pressed
    if (changed || tr.docChanged || tr.selection) {
      if (!now) own = []
      else if (!pressed || tr.docChanged) own = tr.state.selection.ranges
    }
    const isSame = own === value.own && found === value.found
    const ranges = isSame ? value.ranges : found ? [...own, found] : own
    return { focused, menu, pressed, own, found, ranges }
  },
})

export const activeRanges: Extension = [
  active,
  EditorView.focusChangeEffect.of((_, focused) => focus.of(focused)),
  // CodeMirror drops that effect when something else changes the state first,
  // as two changes right after the focus came back do.
  EditorView.updateListener.of(({ view, state }) => {
    if (view.hasFocus === state.field(active).focused) return
    queueMicrotask(() => {
      const { hasFocus: focused } = view
      if (view.dom.isConnected && focused !== view.state.field(active).focused)
        view.dispatch({ effects: focus.of(focused) })
    })
  }),
  EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) return
      view.dispatch({ effects: press.of(true) })
      const release = () => {
        // Closed meanwhile: a link in the note may have opened another one.
        if (view.dom.isConnected) view.dispatch({ effects: press.of(false) })
      }
      window.addEventListener('mouseup', release, { once: true })
    },
  }),
]

/** Compare this between two states to see whether the previews must change. */
export const activeOf = (state: EditorState) => state.field(active).ranges

/** Whether somebody writes here: not when only the search shows something. */
export const hasCursor = (state: EditorState) =>
  state.field(active).own.length > 0

/** True while whole table cells are selected: no mark in them is being edited. */
export const wholeCells = Facet.define<boolean, boolean>({
  combine: values => values.includes(true),
})

/** Whether a selection touches from..to, its ends included. */
export function isActive(state: EditorState, from: number, to: number) {
  const { found, ranges } = state.field(active)
  if (state.facet(wholeCells))
    return found !== null && found.from <= to && found.to >= from
  return ranges.some(r => r.from <= to && r.to >= from)
}
