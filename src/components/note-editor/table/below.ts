/**
 * The line below a table that ends the note. It is not in the text, and going
 * there writes nothing; the first letter typed there does. Also which cell
 * has the cursor that is not in the text, as both are one state.
 */
import {
  EditorSelection,
  type EditorState,
  StateEffect,
  StateField,
} from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { structure } from './guard'
import { type Table, tableAt } from './tables'

export const setUnwritten = StateEffect.define<number | 'below'>()

/** The column of the unwritten cell with the cursor, or the line below. */
export const unwritten = StateField.define<number | 'below' | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects)
      if (effect.is(setUnwritten)) return effect.value
    return tr.docChanged || tr.selection ? null : value
  },
})

/** The table the cursor is below of, in the line that is not there yet. */
export function tableAbove(state: EditorState): Table | null {
  if (state.field(unwritten, false) !== 'below') return null
  return tableAt(state, state.selection.main.head)
}

export function goBelow(view: EditorView, table: Table): boolean {
  view.dispatch({
    selection: EditorSelection.cursor(table.to),
    effects: setUnwritten.of('below'),
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

/** Writes the line, with the blank one that Markdown wants before it. */
export function writeBelow(view: EditorView): boolean {
  const table = tableAbove(view.state)
  if (!table) return false
  view.dispatch({
    changes: { from: table.to, insert: '\n\n' },
    selection: EditorSelection.cursor(table.to + 2),
    annotations: structure.of(true),
    scrollIntoView: true,
    userEvent: 'input.type',
  })
  return true
}

class LineBelow extends WidgetType {
  override eq(): boolean {
    return true
  }

  override toDOM(): HTMLElement {
    const line = document.createElement('div')
    line.className = 'note-cells-below'
    return line
  }
}

const line = Decoration.widget({
  widget: new LineBelow(),
  block: true,
  side: 1,
})

export const lineBelow = [
  unwritten,
  EditorView.decorations.compute([unwritten, 'selection', 'doc'], state => {
    const table = tableAbove(state)
    return table ? Decoration.set(line.range(table.to)) : Decoration.none
  }),
  EditorView.editorAttributes.compute(
    [unwritten],
    (state): Record<string, string> =>
      state.field(unwritten) === 'below' ? { class: 'note-below-table' } : {}
  ),
]
