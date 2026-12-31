/** Marks the line of a diagram's source that has the mistake, while the
 *  source is open. */
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import type { SyntaxNode } from '@lezer/common'

const mark = Decoration.line({ class: 'note-wrong-line' })
const wrong = StateEffect.define<number | null>() // where the line begins

export const wrongLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let now = value.map(tr.changes)
    for (const effect of tr.effects)
      if (effect.is(wrong))
        now =
          effect.value === null
            ? Decoration.none
            : Decoration.set(mark.range(effect.value))
    return now
  },
  provide: field => EditorView.decorations.from(field),
})

/** `line` of the diagram whose block ends at `pos`, from 1. */
export function tellWrongLine(
  view: EditorView,
  pos: number,
  line: number | null
): void {
  const shown = view.state.field(wrongLine, false)
  if (!shown || (line === null && shown.size === 0)) return
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, -1)
  while (node && node.name !== 'FencedCode') node = node.parent
  if (!node) return
  const { doc } = view.state
  const first = doc.lineAt(node.from).number
  const at =
    line === null ? null : doc.line(Math.min(first + line, doc.lines)).from
  // Asked for from within a drawing step, when nothing may be dispatched.
  queueMicrotask(() => {
    if (view.dom.isConnected && (at === null || view.state.doc === doc))
      view.dispatch({ effects: wrong.of(at) })
  })
}
