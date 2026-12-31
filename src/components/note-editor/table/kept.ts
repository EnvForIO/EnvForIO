/**
 * Places in the note that somebody holds on to while time passes: a menu that
 * is open, a drag, tools at selected text, an Undo in a message. Meanwhile
 * another program can change the note. Whoever acts later has to ask here
 * where the place is now, and gets nothing if its text is not the same.
 */
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { Transaction } from '@codemirror/state'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { type Place, type Table, tableAt } from './tables'

interface Range {
  from: number
  to: number
}

class Keeper {
  /** Changes that did not come from another program. */
  own = 0
  // Weak: a menu that is closed need not say so.
  private readonly ranges = new Set<WeakRef<Range>>()

  hold(range: Range): void {
    this.ranges.add(new WeakRef(range))
  }

  update({ docChanged, changes, transactions }: ViewUpdate): void {
    if (!docChanged) return
    if (
      transactions.some(
        tr => tr.docChanged && !tr.annotation(Transaction.remote)
      )
    )
      this.own++
    for (const reference of this.ranges) {
      const range = reference.deref()
      if (!range) this.ranges.delete(reference)
      else {
        range.from = changes.mapPos(range.from, 1)
        range.to = changes.mapPos(range.to, -1)
      }
    }
  }
}

export const keeper = ViewPlugin.fromClass(Keeper)

/** Says where from..to is by then; null when its text has changed. */
export function keep(
  view: EditorView,
  from: number,
  to: number
): () => Range | null {
  const text = view.state.sliceDoc(from, to)
  const range = { from, to }
  view.plugin(keeper)?.hold(range)
  return () =>
    range.from <= range.to && view.state.sliceDoc(range.from, range.to) === text
      ? { ...range }
      : null
}

export type PlaceInTable = Place & { table: Table }

/** The same for a cell. Its table has to be the same as a whole. */
export function keepPlace(
  view: EditorView,
  { table, row, column }: PlaceInTable
): () => PlaceInTable | null {
  const kept = keep(view, table.from, table.to)
  return () => {
    const range = kept()
    const now = range && tableAt(view.state, range.from)
    if (!now || now.from !== range.from || now.to !== range.to) return null
    return { table: now, row, column }
  }
}

export const sayChanged = () => toast(i18n.t('noteTable.changedMeanwhile'))

/** Whether nobody but another program has changed the note since. */
export function keepLast(view: EditorView): () => boolean {
  const own = view.plugin(keeper)?.own
  return () => view.dom.isConnected && view.plugin(keeper)?.own === own
}
