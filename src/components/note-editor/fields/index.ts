/**
 * The `{{fields}}` of a template, in the editor of one (`fields` of the host):
 * those that will be filled are tinted, a misspelled one is underlined and
 * says so, and `{{` offers them all. Nothing of it is there in other notes.
 */
import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete'
import type { EditorState, Extension } from '@codemirror/state'
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { host, type TemplateField } from '../host'
import { isField, likeField } from './names'

const FIELD = /\{\{[ \t]*([^{}\n]*?)[ \t]*\}\}/g

const known = Decoration.mark({ class: 'note-field' })

function wrong(name: string, fields: TemplateField[]): Decoration {
  const like = likeField(name, fields)
  const hint = like
    ? i18n.t('templates.wrongLike', { like })
    : i18n.t('templates.wrong')
  return Decoration.mark({
    class: 'note-field-wrong',
    attributes: { 'data-tip': hint },
  })
}

function draw(view: EditorView, fields: TemplateField[]): DecorationSet {
  const { doc } = view.state
  const marks = []
  let from = 0
  for (const range of view.visibleRanges) {
    // Whole lines, each once: a field does not go over a line's end.
    const start = Math.max(from, doc.lineAt(range.from).from)
    const end = doc.lineAt(range.to).to
    for (const found of doc.sliceString(start, end).matchAll(FIELD)) {
      const at = start + found.index
      const name = found[1] ?? ''
      const mark = isField(name, fields) ? known : wrong(name, fields)
      marks.push(mark.range(at, at + found[0].length))
    }
    from = end + 1
  }
  return Decoration.set(marks)
}

export const templateFields: Extension = ViewPlugin.fromClass(
  class {
    fields: TemplateField[] | undefined
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.fields = host(view.state).fields
      this.decorations = this.drawn(view)
    }

    drawn(view: EditorView): DecorationSet {
      return this.fields ? draw(view, this.fields) : Decoration.none
    }

    update({ view, docChanged, viewportChanged }: ViewUpdate) {
      const { fields } = host(view.state)
      const isOther = fields !== this.fields
      this.fields = fields
      if (isOther || (fields && (docChanged || viewportChanged)))
        this.decorations = this.drawn(view)
    }
  },
  { decorations: plugin => plugin.decorations }
)

const closing = (state: EditorState, at: number) =>
  /^[ \t]*[}｝]{0,2}/.exec(state.sliceDoc(at, at + 6))?.[0].length ?? 0

/** What `{{` offers. A Chinese keyboard gives ｛｛ for the same keys. */
export function suggestFields(
  context: CompletionContext
): CompletionResult | null {
  const { fields } = host(context.state)
  if (!fields) return null
  const open = context.matchBefore(/(?:\{\{|｛｛)[^{}｛｝\n]*$/)
  if (!open) return null
  const typed = open.text.slice(2).trimStart().toLowerCase()
  const option = ({ name, about }: TemplateField): Completion => ({
    label: name,
    detail: about,
    apply: (view, _, from, to) => {
      const insert = `{{${name}}}`
      view.dispatch({
        changes: { from, to: to + closing(view.state, to), insert },
        selection: { anchor: from + insert.length },
        userEvent: 'input.complete',
      })
    },
  })
  const fits = fields.filter(({ name }) => name.includes(typed))
  // Those that begin so come first.
  fits.sort((a, b) => +b.name.startsWith(typed) - +a.name.startsWith(typed))
  return { from: open.from, options: fits.map(option), filter: false }
}
