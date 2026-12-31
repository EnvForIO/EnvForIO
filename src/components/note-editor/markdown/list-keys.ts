/**
 * Enter continues a list or quote and ends it on an empty item; Backspace
 * takes its mark away.
 *
 * Tab and Shift+Tab move a list item, with everything under it, one level.
 * How far depends on the marker ("- " is 2, "10. " is 4), so the result is a
 * real sub-list for any Markdown reader. In a code block they indent; in plain
 * text Tab does nothing, as leading spaces there would mean code. Escape, then
 * Tab, leaves the editor by keyboard (built into CodeMirror).
 */
import { indentLess, indentMore } from '@codemirror/commands'
import {
  deleteMarkupBackward,
  insertNewlineContinueMarkupCommand,
} from '@codemirror/lang-markdown'
import type { ChangeSpec, EditorState } from '@codemirror/state'
import type { EditorView, KeyBinding } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { treeAround } from './reading'

function enclosing(state: EditorState, name: string): SyntaxNode | null {
  // From the end of the line: the start of a nested item is only spaces.
  const { to } = state.doc.lineAt(state.selection.main.head)
  // All of the list, or the end of an item would stay behind.
  let node = treeAround(state, to)?.resolveInner(to, -1) ?? null
  while (node && node.name !== name) node = node.parent
  return node
}

const column = (state: EditorState, pos: number) =>
  pos - state.doc.lineAt(pos).from

/** Where the item's text starts, counted from the start of its line. */
function textColumn(state: EditorState, item: SyntaxNode): number {
  return column(state, item.getChild('ListMark')?.to ?? item.from) + 1
}

function moveItem(view: EditorView, item: SyntaxNode, by: number): void {
  const { doc } = view.state
  const changes: ChangeSpec[] = []
  const last = doc.lineAt(item.to).number
  for (let n = doc.lineAt(item.from).number; n <= last; n++) {
    const line = doc.line(n)
    if (line.length === 0) continue
    if (by > 0) changes.push({ from: line.from, insert: ' '.repeat(by) })
    else {
      const spaces = line.text.length - line.text.trimStart().length
      changes.push({ from: line.from, to: line.from + Math.min(-by, spaces) })
    }
  }
  view.dispatch({ changes, userEvent: by > 0 ? 'input.indent' : 'delete' })
}

function indent(view: EditorView): boolean {
  if (enclosing(view.state, 'FencedCode')) return indentMore(view)
  const item = enclosing(view.state, 'ListItem')
  const above = item?.prevSibling
  // The first item has nothing to go under.
  if (item && above?.name === 'ListItem') {
    const by = textColumn(view.state, above) - column(view.state, item.from)
    moveItem(view, item, by)
  }
  return true
}

function outdent(view: EditorView): boolean {
  if (enclosing(view.state, 'FencedCode')) return indentLess(view)
  const item = enclosing(view.state, 'ListItem')
  const parent = item?.parent?.parent
  if (item && parent?.name === 'ListItem') {
    const by = column(view.state, parent.from) - column(view.state, item.from)
    moveItem(view, item, by)
  }
  return true
}

/**
 * Enter on an empty item ends the list, with a blank line: without it Markdown
 * takes the next line as more of the last item.
 */
function endList(view: EditorView): boolean {
  const { doc, selection } = view.state
  const line = doc.lineAt(selection.main.head)
  const empty = /^ {0,3}(?:[-*+]|\d+[.)])(?: \[[ xX]\])? *$/.test(line.text)
  if (!empty || !selection.main.empty || line.number === 1) return false
  if (selection.main.head !== line.to) return false
  const blank = doc.line(line.number - 1).text.trim() === '' ? '' : '\n'
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: blank },
    selection: { anchor: line.from + blank.length },
    scrollIntoView: true,
    userEvent: 'input',
  })
  return true
}

const goOn = insertNewlineContinueMarkupCommand({ nonTightLists: false })

export const listKeys: KeyBinding[] = [
  { key: 'Tab', run: indent, shift: outdent },
  { key: 'Enter', run: endList },
  {
    key: 'Enter',
    // Otherwise a second Enter spreads a nested list out before it ends it.
    // It also numbers what follows: a list of which the end is not known has
    // an ordinary line break.
    run: view =>
      treeAround(view.state, view.state.selection.main.head) !== null &&
      goOn(view),
  },
  { key: 'Backspace', run: deleteMarkupBackward },
]
