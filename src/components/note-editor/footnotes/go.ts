/**
 * From a mark to what it says and back. Only the page moves: the cursor stays
 * where one was writing, unless the keyboard asked. What was gone to is
 * tinted for a moment.
 */
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view'
import { type Footnotes, footnotesOf } from './find'

const LIT_FOR = 1800 // ms

interface Lit {
  shown: DecorationSet
  /** The mark one came from, to go back to that one of several. */
  from: { key: string; pos: number } | null
}

const light = StateEffect.define<{ from: number; to: number } | null>()
const leave = StateEffect.define<{ key: string; pos: number }>()

const lit = StateField.define<Lit>({
  create: () => ({ shown: Decoration.none, from: null }),
  update({ shown, from }, tr) {
    if (tr.docChanged) {
      shown = shown.map(tr.changes)
      from = from && { ...from, pos: tr.changes.mapPos(from.pos) }
    }
    for (const effect of tr.effects) {
      if (effect.is(leave)) from = effect.value
      if (!effect.is(light)) continue
      const at = effect.value
      shown =
        at && at.to > at.from
          ? Decoration.set(
              Decoration.mark({ class: 'note-lit' }).range(at.from, at.to)
            )
          : Decoration.none
    }
    return { shown, from }
  },
  provide: field => EditorView.decorations.from(field, value => value.shown),
})

const timers = new WeakMap<EditorView, ReturnType<typeof setTimeout>>()

/** Also for other places than footnotes, a heading for example. */
export function showPlace(
  view: EditorView,
  at: { from: number; to: number },
  cursor: number | null,
  effects: StateEffect<unknown>[] = [],
  y: 'center' | 'start' = 'center'
): void {
  view.dispatch({
    effects: [
      ...effects,
      light.of(at),
      EditorView.scrollIntoView(at.from, { y }),
    ],
    selection: cursor === null ? undefined : { anchor: cursor },
    userEvent: 'select',
  })
  clearTimeout(timers.get(view))
  timers.set(
    view,
    setTimeout(() => {
      if (view.dom.isConnected) view.dispatch({ effects: light.of(null) })
    }, LIT_FOR)
  )
}

/** To what the mark at `pos` says. False when that is not written yet. */
export function goToText(
  view: EditorView,
  key: string,
  pos: number,
  withCursor: boolean
): boolean {
  const text = footnotesOf(view.state).texts.get(key)
  if (!text || text.to <= text.start) return false
  const range = { from: text.start, to: text.to }
  showPlace(view, range, withCursor ? text.start : null, [
    leave.of({ key, pos }),
  ])
  return true
}

function markToGoBackTo(notes: Footnotes, key: string, came: Lit['from']) {
  const all = notes.marks.filter(mark => mark.key === key)
  const pos = came?.key === key ? came.pos : -1
  return all.find(mark => mark.from <= pos && pos <= mark.to) ?? all[0]
}

export function goBack(
  view: EditorView,
  key: string,
  withCursor: boolean
): boolean {
  const came = view.state.field(lit).from
  const mark = markToGoBackTo(footnotesOf(view.state), key, came)
  if (!mark) return false
  showPlace(view, mark, withCursor ? mark.to : null)
  return true
}

export const footnoteWays = lit
