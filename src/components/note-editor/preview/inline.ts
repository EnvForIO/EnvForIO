/**
 * The live preview within lines: hides the marks of what is not being edited
 * and draws formulas, check boxes and bullets. Only the visible lines are
 * looked at, so the length of a note does not matter.
 *
 * Nothing here changes the height of a line, and as little as possible its
 * width: `#` marks hang in the margin, bullets and quote marks keep their
 * place, and a line only shows the marks its cursor touches.
 */
import { syntaxTree } from '@codemirror/language'
import type { EditorState, Extension, Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import type { SyntaxNodeRef } from '@lezer/common'
import { diagramOf } from '../diagrams'
import { formulaOf, formulaTex } from '../math/context'
import { DEFINES, takeDefinitions } from '../math/macros'
import { commandsIn } from '../markdown/is-formula'
import { equationNumbers, macrosAt } from '../math/numbers'
import { activeOf, activeRanges, isActive } from './active'
import { CheckboxWidget } from './checkbox-widget'
import { CopyWidget, codeOf } from './copy-widget'
import { LinePrefixes } from './line-prefix'
import { linkTarget, showsTarget } from './link-target'
import { tableAt } from '../table/tables'
import { FormulaWidget } from './math-widget'
import { drawnInLines } from './safe'
import { SECTION } from '@/lib/note-path'

const hidden = Decoration.replace({})
const mark = (name: string) => Decoration.mark({ class: name })
const line = (name: string) => Decoration.line({ class: name })

const hangingMark = mark('note-hanging')
const fadedMark = mark('note-faded') // keeps its place, but is not seen
const code = mark('note-code')
const marked = mark('note-marked')
const tex = mark('note-tex')
const label = mark('note-code-label')
/** `data-to` lets the page mark the links to what it shows beside. */
const link = (target: string) =>
  Decoration.mark({ class: 'note-link', attributes: { 'data-to': target } })
const caption = mark('note-caption')
const heading = [1, 2, 3, 4, 5, 6].map(n => line(`note-heading note-h${n}`))
const codeLine = line('note-code-line')
const texLine = line('note-tex-line')
const tableLine = line('note-table-line')
const ruleLine = line('note-rule')
const propertyLine = line('note-property-line')

/** Between a note and its heading, in place of the `#`. */
class Sign extends WidgetType {
  override eq(): boolean {
    return true
  }
  toDOM(): HTMLElement {
    const element = document.createElement('span')
    element.textContent = SECTION
    return element
  }
}
const between = Decoration.replace({ widget: new Sign() })

class Builder {
  readonly found: Range<Decoration>[] = []
  readonly prefixes: LinePrefixes

  constructor(
    readonly state: EditorState,
    readonly from: number,
    readonly to: number
  ) {
    this.prefixes = new LinePrefixes(state.doc)
  }

  add(decoration: Decoration, from: number, to: number): void {
    if (to > from) this.found.push(decoration.range(from, to))
  }

  /** One decoration for every visible line of from..to. */
  lines(decoration: Decoration, from: number, to: number): void {
    const { doc } = this.state
    const last = doc.lineAt(Math.min(to, this.to)).number
    for (let n = doc.lineAt(Math.max(from, this.from)).number; n <= last; n++)
      this.found.push(decoration.range(doc.line(n).from))
  }

  /** Hides the child marks of an inline node, unless it is being edited. */
  hideMarks(node: SyntaxNodeRef, name: string): void {
    if (isActive(this.state, node.from, node.to)) return
    for (const child of node.node.getChildren(name))
      this.add(hidden, child.from, child.to)
  }

  /** Whether the children of the node still have to be looked at. */
  enter = (node: SyntaxNodeRef): boolean => {
    const { state } = this
    const { name, from, to } = node
    const level = /^ATXHeading(\d)$/.exec(name)?.[1]
    if (level) {
      this.heading(node, Number(level))
      return true
    }
    switch (name) {
      case 'Emphasis':
      case 'StrongEmphasis':
        this.hideMarks(node, 'EmphasisMark')
        return true
      case 'Strikethrough':
        this.hideMarks(node, 'StrikethroughMark')
        return true
      case 'Highlight':
        this.add(marked, from, to)
        this.hideMarks(node, 'HighlightMark')
        return true
      case 'InlineCode':
        this.add(code, from, to)
        this.hideMarks(node, 'CodeMark')
        return false
      case 'Escape':
        if (!isActive(state, from, to)) this.add(hidden, from, from + 1)
        return false
      case 'InlineMath':
        this.formula(node)
        return false
      case 'Link':
      case 'WikiLink':
      case 'Autolink':
      case 'URL':
        return this.link(node)
      case 'Image':
        this.image(node)
        return false
      case 'Blockquote':
        this.prefixes.quote(node.node, this.from, this.to)
        return true
      case 'ListItem':
        this.prefixes.item(node.node, this.from, this.to)
        return true
      case 'Footnote':
        this.prefixes.footnote(node.node, this.from, this.to)
        return true
      case 'TaskMarker':
        this.checkbox(node)
        return false
      case 'HorizontalRule':
        if (!isActive(state, from, to)) this.lines(ruleLine, from, from)
        return false
      case 'FencedCode':
        this.lines(codeLine, from, to)
        this.fences(node)
        this.copy(node)
        return false
      case 'Properties': // as text: see properties/state.ts
        this.lines(propertyLine, from, to)
        return false
      case 'CodeBlock':
        this.lines(codeLine, from, to)
        return false
      case 'MaybeMath':
        return !this.maybeFormula(node)
      case 'OpenMath':
      case 'BlockMath':
      case 'MathDefinitions':
        this.texLines(from, to)
        return false
      case 'Table':
        if (tableAt(state, from)) return true // drawn: its cells are text
        this.lines(tableLine, from, to)
        return false
      default:
        return true
    }
  }

  heading(node: SyntaxNodeRef, level: number): void {
    const { doc } = this.state
    const { from, to } = doc.lineAt(node.from)
    const style = heading[level - 1]
    if (style) this.found.push(style.range(from))
    const sign = node.node.getChild('HeaderMark')
    if (!sign) return
    const active = isActive(this.state, from, to)
    this.add(
      active ? hangingMark : hidden,
      sign.from,
      Math.min(sign.to + 1, to)
    )
  }

  /** `\\(\\own{x}\\)`: a formula where the note has defined `\\own`. */
  maybeFormula({ from, to }: SyntaxNodeRef): boolean {
    const { state } = this
    const macros = macrosAt(state, from)
    const source = state.sliceDoc(from + 2, to - 2)
    if (!commandsIn(source).some(name => macros.has(`\\${name}`))) return false
    if (isActive(state, from, to)) this.add(tex, from, to)
    else {
      const display = state.sliceDoc(from, from + 2) === '\\['
      const widget = new FormulaWidget(source.trim(), display, macros)
      this.add(Decoration.replace({ widget }), from, to)
    }
    return true
  }

  /** Words behind `\end{align}` on its line are text. */
  texLines(from: number, to: number): void {
    const { doc } = this.state
    const last = doc.lineAt(to)
    const isShared = last.text.slice(to - last.from).trim() !== ''
    // Drawn, all of it is one line with them.
    if (isShared && !isActive(this.state, from, to)) return
    if (isShared) {
      this.add(tex, Math.max(from, last.from), to)
      if (last.from <= from) return
    }
    this.lines(texLine, from, isShared ? last.from - 1 : to)
  }

  formula(node: SyntaxNodeRef): void {
    const formula = formulaOf(node.node)
    if (!formula) return
    const { from, to, display } = formula
    // Only definitions: there is nothing to draw.
    const source = formulaTex(this.state, formula)
    const isEmpty =
      DEFINES.test(source) && takeDefinitions(source).tex.trim() === ''
    if (isEmpty || isActive(this.state, from, to)) this.add(tex, from, to)
    else {
      const macros = macrosAt(this.state, from)
      const widget = new FormulaWidget(source, display, macros)
      this.add(Decoration.replace({ widget }), from, to)
    }
  }

  /** Hides the ``` of a code block; the language stays as its label. */
  fences(node: SyntaxNodeRef): void {
    const info = node.node.getChild('CodeInfo')
    if (info) this.add(label, info.from, info.to)
    if (isActive(this.state, node.from, node.to)) return
    const [open, close] = node.node.getChildren('CodeMark')
    if (open) this.add(hidden, open.from, open.to)
    if (close) this.add(fadedMark, close.from, close.to)
  }

  copy(node: SyntaxNodeRef): void {
    const { state } = this
    const text = codeOf(state, node.node)
    if (text.trim() === '') return
    const widget = Decoration.widget({
      widget: new CopyWidget(text, diagramOf(state, node.node) === null),
      side: 1,
    })
    this.found.push(widget.range(state.doc.lineAt(node.from).to))
  }

  /** An address over two lines cannot be hidden: then all of it shows. */
  isBroken(from: number, to: number): boolean {
    return this.state.doc.lineAt(from).to < to
  }

  link(node: SyntaxNodeRef): boolean {
    const { state } = this
    const { from, to } = node
    const found = linkTarget(node.node, (a, b) => state.sliceDoc(a, b))
    if (!found) return true
    this.add(link(found.target), found.from, found.to)
    if (isActive(state, from, to) || this.isBroken(found.to, to)) return false
    this.add(hidden, from, found.from)
    this.add(hidden, found.to, to)
    if (showsTarget(found, node.node)) this.headingSigns(found.from, found.to)
    return false
  }

  /** "Note#Part" reads "Note › Part", and "#Part" is "Part" (`spoken`). */
  headingSigns(from: number, to: number): void {
    const words = this.state.sliceDoc(from, to)
    for (const { 0: sign, index } of words.matchAll(/\s*#[\s#]*/g)) {
      const end = index + sign.length
      const isBetween = index > 0 && end < words.length
      this.add(isBetween ? between : hidden, from + index, from + end)
    }
  }

  image(node: SyntaxNodeRef): void {
    const { from, to } = node
    const close = node.node.getChildren('LinkMark')[1]
    if (!close || !node.node.getChild('URL')) return
    this.add(caption, from + 2, close.from)
    if (isActive(this.state, from, to) || this.isBroken(close.from, to)) return
    this.add(hidden, from, from + 2)
    this.add(hidden, close.from, to)
  }

  checkbox(node: SyntaxNodeRef): void {
    const { state } = this
    const item = node.node.parent?.parent
    const from = item?.getChild('ListMark')?.from ?? node.from
    this.prefixes.extend(node.from, node.to + 1)
    if (isActive(state, from, node.to)) return
    const done = /x/i.test(state.sliceDoc(node.from, node.to))
    const widget = new CheckboxWidget(done)
    this.add(Decoration.replace({ widget }), from, node.to)
  }
}

function build(view: EditorView): DecorationSet {
  const found: Range<Decoration>[] = []
  const tree = syntaxTree(view.state)
  for (const { from, to } of view.visibleRanges) {
    const builder = new Builder(view.state, from, to)
    tree.iterate({ from, to, enter: builder.enter })
    found.push(...builder.found, ...builder.prefixes.decorations())
  }
  return drawnInLines(view.state.doc, found)
}

const plugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = build(view)
    }

    update(update: ViewUpdate): void {
      const { state, startState, docChanged, viewportChanged } = update
      const stale =
        docChanged ||
        viewportChanged ||
        activeOf(state) !== activeOf(startState) ||
        syntaxTree(state) !== syntaxTree(startState)
      if (stale) this.decorations = build(update.view)
    }
  },
  { decorations: value => value.decorations }
)

export const inlinePreview: Extension = [activeRanges, equationNumbers, plugin]
