/**
 * Selecting rows as in Zotero and Explorer: a click takes one, Ctrl adds or
 * removes one, Shift takes everything from the last plain click to here.
 */
export interface Selection {
  ids: string[]
  anchor: string | null // where a Shift range starts
  cursor: string | null // where the arrow keys go on from
}

export const NOTHING: Selection = { ids: [], anchor: null, cursor: null }

export const only = (id: string): Selection => ({
  ids: [id],
  anchor: id,
  cursor: id,
})

export function select(
  selection: Selection,
  all: string[], // the ids in the list, in order
  id: string,
  mode: 'one' | 'toggle' | 'range'
): Selection {
  if (mode === 'toggle') {
    const ids = selection.ids.includes(id)
      ? selection.ids.filter(i => i !== id)
      : [...selection.ids, id]
    return { ids, anchor: id, cursor: id }
  }
  const from = all.indexOf(selection.anchor ?? '')
  if (mode === 'one' || from < 0) return only(id)
  const to = all.indexOf(id)
  return {
    ids: all.slice(Math.min(from, to), Math.max(from, to) + 1),
    anchor: selection.anchor,
    cursor: id,
  }
}
