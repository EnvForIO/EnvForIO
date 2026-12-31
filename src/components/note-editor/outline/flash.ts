/** Tints a line for a moment, so that one sees where one has come to. */
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view'

const LIT_FOR = 1800 // ms

const light = StateEffect.define<number | null>({
  map: (pos, changes) => (pos === null ? null : changes.mapPos(pos)),
})
const line = Decoration.line({ class: 'note-line-lit' })

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(shown, tr) {
    if (tr.docChanged) shown = shown.map(tr.changes)
    for (const effect of tr.effects)
      if (effect.is(light))
        shown =
          effect.value === null
            ? Decoration.none
            : Decoration.set(line.range(tr.state.doc.lineAt(effect.value).from))
    return shown
  },
  provide: field => EditorView.decorations.from(field),
})

const timers = new WeakMap<EditorView, ReturnType<typeof setTimeout>>()

function show(view: EditorView, pos: number): void {
  view.dispatch({ effects: light.of(pos) })
  clearTimeout(timers.get(view))
  const off = () => {
    if (view.dom.isConnected) view.dispatch({ effects: light.of(null) })
  }
  timers.set(view, setTimeout(off, LIT_FOR))
}

export const flash = { field, show }
