/**
 * The lines of a comparison with those far from any change folded away: one
 * line stays on each side of a change.
 */
import type { LineRow } from '@/lib/tauri-bindings'

export type Stretch =
  | { type: 'rows'; at: number; rows: LineRow[] }
  | { type: 'folded'; at: number; rows: LineRow[] }

export function folded(rows: readonly LineRow[]): Stretch[] {
  const isNear = (i: number) =>
    [i - 1, i, i + 1].some(j => rows[j] !== undefined && rows[j].how !== 'Same')
  const stretches: Stretch[] = []
  let i = 0
  while (i < rows.length) {
    const near = isNear(i)
    let end = i + 1
    while (end < rows.length && isNear(end) === near) end++
    // To fold a single line away would save nothing.
    const type = near || end - i < 2 ? 'rows' : 'folded'
    const last = stretches.at(-1)
    const some = rows.slice(i, end)
    if (type === 'rows' && last?.type === 'rows') last.rows.push(...some)
    else stretches.push({ type, at: i, rows: some })
    i = end
  }
  return stretches
}
