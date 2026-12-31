/**
 * Keeps a table a table while its cells are edited as text. Every change that
 * comes from the person at the keyboard passes here, whoever makes it: a key,
 * an input method, a paste, a suggestion that is taken.
 *
 * - What is written stays in its cell: a bar gets its backslash, a line break
 *   becomes a space.
 * - What is deleted is what the cells say, never the bars between them.
 * - Text typed right below a table gets a blank line before it; Markdown would
 *   take it for one more row. That line need not be there yet (`below.ts`).
 * - Where a bar stands in line with the ones of the |---| line, it stays there
 *   as long as the spaces of its own cell allow. Nothing else is aligned.
 *
 * Undo, and changes from outside, are not touched.
 */
import { isolateHistory } from '@codemirror/commands'
import {
  Annotation,
  type ChangeSpec,
  EditorState,
  StateEffect,
  Transaction,
} from '@codemirror/state'
import { tableAbove } from './below'
import {
  type Cell,
  forCell,
  isEscaped,
  OTHER_BLOCK,
  rowOf,
  widthOf,
} from './rows'
import { placeAt, rowAt, startOfRow, type Table, tablesOf } from './tables'

/** On what this folder itself does to rows and columns. */
export const structure = Annotation.define<boolean>()

interface Edit {
  from: number
  to: number
  insert: string
}

/** How long the text of a cell was while its bar stood in line. */
export interface Measured {
  pos: number
  measure: (text: string) => number
  width: number
}

/** Numbers have their spaces before them. Who types, an input method or what
 *  completes a formula, counts on its place in the text, so these spaces
 *  change only afterwards: see `padding.ts`. */
export const padLater = StateEffect.define<Measured>({
  map: (value, changes) => ({ ...value, pos: changes.mapPos(value.pos, -1) }),
})

/** The cells whose bar stays in line, by where they start. Several changes at
 *  once can be in one cell: bold puts a sign on either side. */
type Pads = Map<number, Measured & { cell: Cell; more: number; toEnd: boolean }>

/** One change as it may be: first the text itself, then what goes with it. */
interface Fitted {
  edits: Edit[]
  /** Where the text went, and how much was put in front of it there. */
  at: number
  lead: number
}

/** `count` spaces less (or more, if negative) around what a cell says. */
export function repad(cell: Cell, count: number, toEnd: boolean): Edit[] {
  const before = Math.max(0, cell.from - cell.start - 1)
  const after = Math.max(0, cell.end - cell.to - 1)
  if (count < 0) {
    const at = toEnd ? cell.start : cell.end
    return [{ from: at, to: at, insert: ' '.repeat(-count) }]
  }
  const first = Math.min(count, toEnd ? before : after)
  const second = Math.min(count - first, toEnd ? after : before)
  const [left, right] = toEnd ? [first, second] : [second, first]
  return [
    { from: cell.start, to: cell.start + left, insert: '' },
    { from: cell.end - right, to: cell.end, insert: '' },
  ].filter(edit => edit.to > edit.from)
}

/** How a text is measured if the bar after the cell is in line, else null. */
export function measureOf(
  state: EditorState,
  table: Table,
  line: { from: number; text: string },
  cell: Cell,
  column: number
): ((text: string) => number) | null {
  const ruler = state.doc.line(table.first + 1).text
  const start = startOfRow(table, table.first + 1, ruler)
  const bar = rowOf(ruler, start).cells[column]?.end
  const at = cell.end - line.from
  if (bar === undefined || line.text[at] !== '|' || ruler[bar] !== '|')
    return null
  if (widthOf(line.text.slice(0, at)) === widthOf(ruler.slice(0, bar)))
    return widthOf
  return at === bar ? text => text.length : null
}

/** The changes for `insert` in place of from..to, both within one cell. */
function editCell(
  state: EditorState,
  table: Table,
  row: number,
  column: number,
  { from, to, insert }: Edit,
  isComposed: boolean,
  pads: Pads
): { edits: Edit[]; lead: number } {
  const { cells, line, opens, closes } = rowAt(state, table, row)
  const found = cells[column]
  if (!found) return { edits: [], lead: 0 }
  // With the spaces typed last behind its text.
  const cell = { ...found, to: Math.max(found.to, to) }
  const before = state.sliceDoc(cell.from, from)
  const text = forCell(insert, before)
  const old = state.sliceDoc(cell.from, cell.to)
  const now = before + text + state.sliceDoc(to, cell.to)
  if (now === old) return { edits: [], lead: 0 }
  const own = { from, to, insert: text }
  const edits: Edit[] = [own]
  // A bar right after it can lose its backslash, or have it made a text.
  const after = state.sliceDoc(to, cell.to)
  const signs = /^\\*(?=\|)/.exec(after)?.[0]
  const left = before + text + (signs ?? '')
  if (signs !== undefined && !isEscaped(left, left.length)) {
    const bar = to + signs.length
    if (text === '' && signs === '') own.to += 1
    // One backslash of two that make a sign: both.
    else if (text === '' && before.endsWith('\\')) own.from -= 1
    else if (text !== '') own.insert += '\\'
    else edits.push({ from: bar, to: bar, insert: '\\' })
  }

  const measure = isComposed
    ? null // see compose.ts
    : measureOf(state, table, line, cell, column)
  if (measure) {
    const more = measure(now) - measure(old)
    const last = pads.get(cell.start)
    pads.set(cell.start, {
      cell: last && last.cell.to > cell.to ? last.cell : cell,
      more: more + (last?.more ?? 0),
      toEnd: table.align[column] === 'end',
      pos: cell.from,
      measure,
      width: last?.width ?? measure(old),
    })
  }
  // "a\|" would not end the cell any more.
  if (cell.to === cell.end && now !== '' && isEscaped(now, now.length))
    edits.push({ from: cell.end, to: cell.end, insert: ' ' })
  // Without its bar an empty cell at the edge would be none.
  const isEmpty = now.trim() === ''
  const needsBar = !opens && column === 0 && (isEmpty || OTHER_BLOCK.test(now))
  // While an input method is at work, nothing left of it may change.
  const barHere = needsBar && !isComposed && from === cell.start
  if (barHere) own.insert = `| ${own.insert}`
  else if (needsBar && !isComposed)
    edits.push({ from: cell.start, to: cell.start, insert: '| ' })
  if (!closes && column === cells.length - 1 && isEmpty)
    edits.push({ from: cell.end, to: cell.end, insert: ' |' })
  return { edits, lead: barHere ? 2 : 0 }
}

/** Whether from..to is whole rows with a line break each, without the head. */
function isRows(state: EditorState, table: Table, from: number, to: number) {
  const first = state.doc.lineAt(from)
  if (first.number > table.first + 1 && first.from === from)
    return state.doc.lineAt(to).from === to
  if (first.to !== from || first.number <= table.first) return false
  return state.doc.lineAt(to).to === to && to <= table.to
}

function fit(
  state: EditorState,
  change: Edit,
  isComposed: boolean,
  pads: Pads
): Fitted {
  const { from, to, insert } = change
  // The first text in the line below a table that ends the note.
  if (tableAbove(state)?.to === from && insert !== '') {
    const line = { from, to, insert: `\n\n${insert}` }
    return { edits: [line], at: from, lead: 2 }
  }
  const touched = tablesOf(state).filter(
    t => !t.source && from <= t.to && to >= t.from
  )
  if (touched.length === 0) {
    const line = state.doc.lineAt(from)
    const isBelow = tablesOf(state).some(
      t => !t.source && t.last === line.number - 1
    )
    if (!isBelow || line.length > 0 || /^\n|^$/.test(insert))
      return { edits: [change], at: from, lead: 0 }
    const below = { from, to, insert: `\n${insert}` }
    return { edits: [below], at: from, lead: 1 }
  }

  const edits: Edit[] = []
  let at = -1 // where the text went
  let lead = 0
  let outside = from // from here on, what is not in a table is still to delete
  const deleteTo = (end: number) => {
    const isFirst = at < 0 && outside === from
    if (isFirst) at = from
    if (isFirst || end > outside)
      edits.push({
        from: outside,
        to: Math.max(outside, end),
        insert: isFirst ? insert : '',
      })
  }
  for (const table of touched) {
    // All of it goes.
    if (from < table.from && to > table.to) continue
    if (insert === '' && isRows(state, table, from, to))
      return { edits: [change], at: from, lead: 0 }
    if (from < table.from) {
      // A blank line before it stays, too.
      const isBlank = state.sliceDoc(table.from - 2, table.from) === '\n\n'
      deleteTo(Math.max(from, table.from - (isBlank ? 2 : 1)))
    }
    const top = placeAt(state, table, Math.max(from, table.from))
    const bottom = placeAt(state, table, Math.min(to, table.to))
    for (let row = top.row; row <= bottom.row; row++) {
      rowAt(state, table, row).cells.forEach((cell, column) => {
        const holds = at < 0 && row === top.row && column === top.column
        // Behind its text, where a space was just typed, is still the cell.
        const last =
          from <= cell.end ? Math.max(cell.to, Math.min(to, cell.end)) : cell.to
        const start = Math.min(Math.max(from, cell.from), last)
        const end = Math.max(Math.min(to, last), start)
        if (!holds && (from > last || end === start)) return
        const text = holds ? insert : ''
        const piece = { from: start, to: end, insert: text }
        const made = editCell(
          state,
          table,
          row,
          column,
          piece,
          isComposed,
          pads
        )
        edits.push(...made.edits)
        if (holds) [at, lead] = [start, made.lead]
      })
    }
    // What comes after it keeps a blank line before it.
    outside = Math.min(state.doc.length, table.to + 2)
  }
  if (to > outside) deleteTo(to)
  return { edits, at: at < 0 ? from : at, lead }
}

const isSame = (a: Edit | undefined, b: Edit) =>
  a?.from === b.from && a.to === b.to && a.insert === b.insert

export const tableGuard = EditorState.transactionFilter.of(tr => {
  if (!tr.docChanged || tr.annotation(structure)) return tr
  const isTyped = ['input', 'delete', 'move', 'comment'].some(event =>
    tr.isUserEvent(event)
  )
  const state = tr.startState
  const drawn = isTyped ? tablesOf(state).filter(table => !table.source) : []
  if (drawn.length === 0) return tr
  const changes: (Edit & { fromB: number; toB: number })[] = []
  let touches = false
  tr.changes.iterChanges((from, to, fromB, toB, text) => {
    touches ||= drawn.some(t => from <= t.to + 1 && to >= t.from)
    changes.push({ from, to, fromB, toB, insert: text.toString() })
  })
  if (!touches) return tr
  // Spaces before a row, or a comment around it, mean nothing in a table.
  if (['input.indent', 'delete.dedent', 'comment'].some(e => tr.isUserEvent(e)))
    return []

  const isComposed = tr.isUserEvent('input.type.compose')
  const pads: Pads = new Map()
  const fitted = changes.map(change => {
    const { from, to, insert } = change
    return { ...change, ...fit(state, { from, to, insert }, isComposed, pads) }
  })
  const all = [...pads.values()]
  const spaces = all
    .filter(({ toEnd }) => !toEnd)
    .flatMap(({ cell, more }) => repad(cell, more, false))
    // Only behind the text.
    .filter(({ from }) => all.every(({ cell }) => from !== cell.start))
  const later = all
    .filter(({ toEnd }) => toEnd)
    .map(({ pos, measure, width }) => padLater.of({ pos, measure, width }))
  // As it was, but for the spaces: then the change itself stays as it is.
  if (
    fitted.every(
      ({ edits, lead, ...change }) => !lead && isSame(edits[0], change)
    )
  ) {
    const more = [...fitted.flatMap(({ edits }) => edits.slice(1)), ...spaces]
    if (more.length + later.length === 0) return tr
    return [tr, { changes: more, effects: later }]
  }

  const edits: ChangeSpec[] = [
    ...fitted.flatMap(({ edits }) => edits),
    ...spaces,
  ]
  const made = state.changes(edits)
  const place = (pos: number): number => {
    const change = fitted.find(c => pos >= c.fromB && pos <= c.toB)
    if (!change) return made.mapPos(tr.changes.invertedDesc.mapPos(pos), 1)
    const { at, lead, insert, fromB, edits } = change
    // Without a text there is only the place it was taken from.
    const text = edits.find(e => e.from === at)?.insert ?? ''
    const typed = insert.slice(0, pos - fromB)
    const length =
      text.slice(lead) === insert
        ? typed.length
        : forCell(typed, state.sliceDoc(at - 1, at)).length
    // At its end also behind what had to be added.
    const isEnd = pos === change.toB
    return made.mapPos(at, -1) + (isEnd ? text.length : lead + length)
  }
  const { main } = tr.newSelection
  const event = tr.annotation(Transaction.userEvent)
  const isolated = tr.annotation(isolateHistory)
  return {
    changes: made,
    selection: tr.selection && {
      anchor: place(main.anchor),
      head: place(main.head),
    },
    effects: [...tr.effects, ...StateEffect.mapEffects(later, made)],
    scrollIntoView: tr.scrollIntoView,
    annotations: [
      ...(event ? [Transaction.userEvent.of(event)] : []),
      ...(isolated ? [isolateHistory.of(isolated)] : []),
    ],
  }
})
