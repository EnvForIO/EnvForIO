/**
 * Which review a pasted text belongs to, when a reviewer is here already
 * without one: his score was noted first, or the text is gone (a restored
 * backup, or the user deleted it). By the reviewer's name, else by the same
 * score, else in their order. null: a reviewer who is not here yet.
 */
import type { Review } from '@/lib/tauri-bindings'

type Whose = Pick<Review, 'reviewer' | 'score' | 'isMeta'>

const plain = (name: string) =>
  name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

const SAME: ((a: Whose, b: Whose) => boolean)[] = [
  (a, b) => plain(a.reviewer) === plain(b.reviewer),
  (a, b) => a.isMeta === b.isMeta && a.score !== null && a.score === b.score,
  (a, b) => a.isMeta === b.isMeta,
]

export function matchTexts(
  drafts: Whose[],
  without: (Whose & Pick<Review, 'id'>)[]
): (number | null)[] {
  const left = [...without]
  const found = drafts.map((): number | null => null)
  for (const isSame of SAME)
    drafts.forEach((draft, i) => {
      if (found[i] !== null) return
      const at = left.findIndex(review => isSame(draft, review))
      if (at !== -1) found[i] = left.splice(at, 1)[0]?.id ?? null
    })
  return found
}
