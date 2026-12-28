/** What to select once `gone` is deleted: the next row, else the one before.
 *  `ids` still has it; null when nothing is left or it was not in the list. */
export function neighbour<Id>(ids: Id[], gone: Id): Id | null {
  const at = ids.indexOf(gone)
  return at < 0 ? null : (ids[at + 1] ?? ids[at - 1] ?? null)
}
