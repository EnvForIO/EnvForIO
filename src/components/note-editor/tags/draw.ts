/**
 * How a tag looks, and what a click on it does: it shows the notes that have
 * it (`openTag` of the host). Where the host has nothing to show, a tag is
 * text like any other.
 */
import { syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { host } from '../host'
import { isActive } from '../preview/active'
import { linkTarget } from '../preview/link-target'

const LONG = 30 // characters; it may break between lines

function build(view: EditorView): DecorationSet {
  const { state } = view
  if (!host(state).openTag) return Decoration.none
  const attributes = { 'data-tip': i18n.t('noteTags.showNotes') }
  const tag = Decoration.mark({ class: 'note-tag', attributes })
  const long = Decoration.mark({ class: 'note-tag note-tag-long', attributes })
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges)
    syntaxTree(state).iterate({
      from,
      to,
      enter: ({ name, from, to, node }) => {
        if (name === 'Tag')
          found.push((to - from > LONG ? long : tag).range(from, to))
        // Its words are those of the link.
        return !linkTarget(node, (a, b) => state.sliceDoc(a, b))
      },
    })
  return Decoration.set(found, true)
}

const look = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = build(view)
    }

    update({
      view,
      state,
      startState,
      docChanged,
      viewportChanged,
    }: ViewUpdate) {
      const isStale =
        docChanged ||
        viewportChanged ||
        syntaxTree(state) !== syntaxTree(startState)
      if (isStale) this.decorations = build(view)
    }
  },
  { decorations: value => value.decorations }
)

/** The tag around `pos`, without its `#`. */
function tagAt(state: EditorState, pos: number) {
  for (const side of [1, -1] as const) {
    const { name, from, to } = syntaxTree(state).resolveInner(pos, side)
    if (name === 'Tag') return { from, to, name: state.sliceDoc(from + 1, to) }
  }
  return null
}

function clicked(view: EditorView, event: MouseEvent) {
  const element = (event.target as Element).closest<HTMLElement>('.note-tag')
  if (!element || event.button !== 0) return null
  const tag = tagAt(view.state, view.posAtDOM(element))
  const isSure = event.ctrlKey || event.metaKey
  // As a link: one that is being written is text.
  const isEdited = tag && isActive(view.state, tag.from, tag.to)
  return isEdited && !isSure ? null : tag
}

export const tagLook = [
  look,
  EditorView.domEventHandlers({
    mousedown(event, view) {
      if (!clicked(view, event)) return false
      event.preventDefault() // the cursor stays where it is
      return true
    },
    click(event, view) {
      const tag = clicked(view, event)
      if (tag) host(view.state).openTag?.(tag.name)
      return tag !== null
    },
  }),
  keymap.of([
    {
      key: 'Mod-Enter',
      run({ state }) {
        const { openTag } = host(state)
        const tag = tagAt(state, state.selection.main.head)
        if (tag) openTag?.(tag.name)
        return tag !== null && openTag !== undefined
      },
    },
  ]),
]
