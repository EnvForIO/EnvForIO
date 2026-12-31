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
  ranges: readonly Range[]
}

const focus = StateEffect.define<boolean>()
const press = StateEffect.define<boolean>()
export const menuOpen = StateEffect.define<boolean>()

const active = StateField.define<Active>({
  create: () => ({
    focused: false,
    menu: false,
    pressed: false,
    ranges: [],
  }),
  update(value, tr) {
    let { focused, menu, pressed } = value
    for (const effect of tr.effects) {
      if (effect.is(focus)) focused = effect.value
      if (effect.is(menuOpen)) menu = effect.value
      if (effect.is(press)) pressed = effect.value
    }
    const now = focused || menu
    const changed =
      now !== (value.focused || value.menu) || pressed !== value.pressed
    let ranges = value.ranges
    if (changed || tr.docChanged || tr.selection) {
      if (!now) ranges = []
      else if (!pressed || tr.docChanged) ranges = tr.state.selection.ranges
    }
    return { focused, menu, pressed, ranges }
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

/** True while whole table cells are selected: no mark in them is being edited. */
export const wholeCells = Facet.define<boolean, boolean>({
  combine: values => values.includes(true),
})

/** Whether a selection touches from..to, its ends included. */
export function isActive(state: EditorState, from: number, to: number) {
  if (state.facet(wholeCells)) return false
  return activeOf(state).some(r => r.from <= to && r.to >= from)
}
