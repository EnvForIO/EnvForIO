/**
 * What the editor remembers while a formula is typed: the empty places a
 * shortcut leaves behind, for Tab and Shift+Tab, and a few things that only
 * hold for the very next key. A shortcut used inside another one's place adds
 * its places among the others, so Tab walks through a fraction in a square
 * root from the inside out. All is dropped when the cursor leaves the formula.
 */
import { MapMode, StateEffect, StateField } from '@codemirror/state'
import { formulaAt } from './context'

interface Place {
  from: number
  to: number // grows with what is typed into it
}

/** Known only until the next key or click. */
interface JustNow {
  /** Where a command such as \alpha was just written. */
  commandEnd?: number
  /** Where a script such as _i was just typed. */
  scriptEnd?: number
  /** A shortcut's text, still untouched. */
  template?: { from: number; to: number }
}

interface Memory {
  places: readonly Place[]
  justNow: JustNow
}

const nothing: JustNow = {}
const none: Memory = { places: [], justNow: nothing }

/** Positions are those of the new document; `at` are new empty places. */
export const remember = StateEffect.define<JustNow & { at?: number[] }>()

export const memory = StateField.define<Memory>({
  create: () => none,
  update(value, tr) {
    if (!tr.docChanged && !tr.selection && tr.effects.length === 0) return value
    let places = value.places.flatMap(({ from, to }) => {
      // A place whose surroundings are deleted, as undo does, is gone.
      if (tr.changes.mapPos(from, -1, MapMode.TrackDel) === null) return []
      return [
        { from: tr.changes.mapPos(from, -1), to: tr.changes.mapPos(to, 1) },
      ]
    })
    let justNow = tr.docChanged || tr.selection ? nothing : value.justNow
    for (const effect of tr.effects) {
      if (!effect.is(remember)) continue
      const { at = [], ...rest } = effect.value
      justNow = rest
      const added = at.map(at => ({ from: at, to: at }))
      places = [...places, ...added].sort((a, b) => a.from - b.from)
    }
    if (places.length > 0) {
      const formula = formulaAt(tr.state, tr.state.selection.main.head)
      places = formula
        ? places.filter(p => p.from >= formula.start && p.to <= formula.end)
        : []
    }
    return places.length === 0 && justNow === nothing
      ? none
      : { places, justNow }
  },
})
