/**
 * Blocks drawn in place of their source: formulas on lines of their own, and the
 * picture above an image's line. Being taller than a line, they have to come
 * from a state field rather than from the view plugin in `inline.ts`.
 *
 * Kept from jumping: an image's line stays
 * as its caption, and a formula's source opens above its picture.
 */
import { syntaxTree } from '@codemirror/language'
import {
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  keymap,
  type DecorationSet,
} from '@codemirror/view'
import type { Tree } from '@lezer/common'
import { hiddenBy } from '../folding/folds'
import { diagramOf, DiagramPreview, DiagramWidget } from '../diagrams'
import { isBlankScan } from '../math/drawable'
import { drawnAt, equationNumbers, isDefining } from '../math/numbers'
import { activeOf, activeRanges, isActive } from './active'
import { ImageWidget, imageSource } from './image-widget'
import { FormulaBlockWidget, FormulaPreview } from './math-widget'
import { tablePreview } from '../table/show'

/** A drawn block: `closed` in place of its source, `open` beside it. */
interface Block {
  from: number
  to: number
  closed: Range<Decoration>
  open: Range<Decoration> | null
}

interface Blocks {
  tree: Tree
  blocks: readonly Block[]
  shown: DecorationSet
  /** Blocks whose source is hidden, for the arrow keys. */
  hidden: readonly Block[]
}

/** What may hold a block, and what its text has if it does. */
const CONTAINERS =
  /^(Blockquote|BulletList|OrderedList|ListItem|Footnote|Paragraph)$/
const BLOCK_SIGNS = /\$\$|\\\[|\\begin\{|!\[|mermaid/i

function findBlocks(state: EditorState, tree: Tree): Block[] {
  const { doc } = state
  const blocks: Block[] = []
  // A widget that stands for whole lines is a block to CodeMirror; one after
  // a list bullet is not, and is only styled as one.
  const drawn = (
    from: number,
    to: number,
    widget: FormulaBlockWidget | DiagramWidget
  ) => {
    const whole = doc.lineAt(from).from === from && doc.lineAt(to).to === to
    return Decoration.replace({ widget, block: whole }).range(from, to)
  }
  tree.iterate({
    enter: ref => {
      const { name, from, to } = ref
      if (name === 'BlockMath') {
        const formula = drawnAt(state, from)
        // One with nothing but definitions stays as it is written.
        if (
          formula &&
          !(isBlankScan(formula.scan) && isDefining(state, from))
        ) {
          const preview = new FormulaPreview(formula)
          blocks.push({
            from,
            to,
            closed: drawn(from, to, new FormulaBlockWidget(formula)),
            open: Decoration.widget({
              widget: preview,
              block: true,
              side: 1,
            }).range(doc.lineAt(to).to),
          })
        }
      } else if (name === 'FencedCode') {
        const source = diagramOf(state, ref.node)
        if (source !== null)
          blocks.push({
            from,
            to,
            closed: drawn(from, to, new DiagramWidget(source)),
            open: Decoration.widget({
              widget: new DiagramPreview(source),
              block: true,
              side: 1,
            }).range(doc.lineAt(to).to),
          })
      } else if (name === 'Image') {
        const source = imageSource(state, ref.node)
        const line = doc.lineAt(from).from
        if (source) {
          const picture = Decoration.widget({
            widget: new ImageWidget(source, doc.sliceString(from, to)),
            block: true,
            side: -1,
          }).range(line)
          blocks.push({ from: line, to: line, closed: picture, open: picture })
        }
      }
      if (name === 'Document') return true
      // Runs on every key: a long list without any block is not gone through.
      return (
        CONTAINERS.test(name) && BLOCK_SIGNS.test(doc.sliceString(from, to))
      )
    },
  })
  return blocks
}

function show(
  state: EditorState,
  tree: Tree,
  blocks: readonly Block[]
): Blocks {
  const open = new Set(blocks.filter(b => isActive(state, b.from, b.to)))
  const drawn = blocks.map(b => (open.has(b) ? b.open : b.closed))
  return {
    tree,
    blocks,
    shown: Decoration.set(
      drawn.filter(d => d !== null),
      true
    ),
    hidden: blocks.filter(b => !open.has(b) && b.to > b.from),
  }
}

const field = StateField.define<Blocks>({
  create(state) {
    const tree = syntaxTree(state)
    return show(state, tree, findBlocks(state, tree))
  },
  update(value, tr) {
    const tree = syntaxTree(tr.state)
    if (tr.docChanged || tree !== value.tree)
      return show(tr.state, tree, findBlocks(tr.state, tree))
    if (activeOf(tr.state) === activeOf(tr.startState)) return value
    const next = show(tr.state, tree, value.blocks)
    const same =
      next.hidden.length === value.hidden.length &&
      next.hidden.every((block, i) => block === value.hidden[i])
    return same ? value : next
  },
  provide: f => EditorView.decorations.from(f, value => value.shown),
})

export const blocksOf = (state: EditorState) => state.field(field).hidden

/** Up and Down go into a drawn block instead of over it. */
function enterBlock(view: EditorView, forward: boolean): boolean {
  const { main } = view.state.selection
  if (!main.empty) return false
  const target = view.moveVertically(main, forward).head
  const over = blocksOf(view.state).filter(
    b =>
      (forward
        ? b.from > main.head && b.from <= target
        : b.to < main.head && b.to >= target) && !hiddenBy(view.state, b.from)
  )
  const block = forward ? over[0] : over.at(-1)
  if (!block) return false
  // The last line of the source, when coming from below.
  const anchor = forward ? block.from : view.state.doc.lineAt(block.to).from
  view.dispatch({
    selection: { anchor: Math.max(anchor, block.from) },
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

export const blockPreview: Extension = [
  activeRanges,
  equationNumbers,
  field,
  tablePreview,
  keymap.of([
    { key: 'ArrowDown', run: view => enterBlock(view, true) },
    { key: 'ArrowUp', run: view => enterBlock(view, false) },
  ]),
]
