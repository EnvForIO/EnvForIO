/**
 * Brings a change made outside the editor into it, line by line, so that the
 * cursor, the selection, the scroll position and the undo history stay where
 * the text around them did.
 *
 * The idea is VS Code's (`_computeEdits` in modelService.ts), which replaces
 * all between the first and the last changed line; here each change is one.
 */
import {
  ChangeSet,
  Text,
  Transaction,
  type ChangeSpec,
} from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { OutsideChange } from './host'

const MOST_CELLS = 4_000_000 // of the table below; more is replaced as one

/** The changes that make `to` of `from`, as few lines as possible. */
export function lineChanges(from: string, to: string): ChangeSpec[] {
  const a = from.split('\n')
  const b = to.split('\n')
  let top = 0
  while (top < a.length && top < b.length && a[top] === b[top]) top++
  let endA = a.length
  let endB = b.length
  while (endA > top && endB > top && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }

  // Which lines in between are in both: the longest common subsequence.
  const rows = endA - top
  const columns = endB - top
  const width = columns + 1
  const small = rows * columns <= MOST_CELLS
  const longest = new Uint32Array(small ? (rows + 1) * width : 0)
  const at = (i: number, j: number) => longest[i * width + j] ?? 0
  if (small)
    for (let i = rows - 1; i >= 0; i--)
      for (let j = columns - 1; j >= 0; j--)
        longest[i * width + j] =
          a[top + i] === b[top + j]
            ? at(i + 1, j + 1) + 1
            : Math.max(at(i + 1, j), at(i, j + 1))

  const starts: number[] = [] // where each line of `from` begins
  let offset = 0
  for (const line of a) {
    starts.push(offset)
    offset += line.length + 1
  }
  const changes: ChangeSpec[] = []
  const replace = (i0: number, i1: number, j0: number, j1: number) => {
    if (i0 === i1 && j0 === j1) return
    let old = a.slice(top + i0, top + i1).join('\n')
    let now = b.slice(top + j0, top + j1).join('\n')
    let start = starts[top + i0] ?? from.length
    if (i0 === i1 || j0 === j1) {
      // Whole lines come or go with one line end: the one after them, or
      // the one before when they are the last.
      const isLast = top + i1 === a.length
      if (isLast && i0 < i1) start -= 1
      if (i0 === i1) now = isLast ? `\n${now}` : `${now}\n`
      else old = isLast ? `\n${old}` : `${old}\n`
    }
    // Only what differs, so a cursor in the same line can stay.
    let same = 0
    while (same < old.length && same < now.length && old[same] === now[same])
      same++
    let end = 0
    while (
      end < old.length - same &&
      end < now.length - same &&
      old[old.length - 1 - end] === now[now.length - 1 - end]
    )
      end++
    changes.push({
      from: start + same,
      to: start + old.length - end,
      insert: Text.of(now.slice(same, now.length - end).split('\n')),
    })
  }
  if (!small) {
    replace(0, rows, 0, columns)
    return changes
  }
  let i = 0
  let j = 0
  while (i < rows || j < columns) {
    const [i0, j0] = [i, j]
    while (
      (i < rows || j < columns) &&
      !(i < rows && j < columns && a[top + i] === b[top + j])
    ) {
      if (j >= columns || (i < rows && at(i + 1, j) >= at(i, j + 1))) i++
      else j++
    }
    replace(i0, i, j0, j)
    while (i < rows && j < columns && a[top + i] === b[top + j]) {
      i++
      j++
    }
  }
  return changes
}

export function applyOutside(view: EditorView, change: OutsideChange): void {
  const from = change.from.replace(/\r\n?/g, '\n')
  const to = change.text.replace(/\r\n?/g, '\n')
  const typed = ChangeSet.of(
    lineChanges(from, view.state.doc.toString()),
    from.length
  )
  const outside = ChangeSet.of(lineChanges(from, to), from.length)
  if (outside.empty) return
  view.dispatch({
    changes: outside.map(typed),
    // Ctrl+Z takes back what was typed here, not what came from elsewhere.
    annotations: [
      Transaction.addToHistory.of(false),
      Transaction.remote.of(true),
    ],
  })
}
