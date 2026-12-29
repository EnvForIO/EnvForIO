/** The overall score: as noted, else what the area chair or editor gave. */
import { isMeta } from '@/api/submission-edits'
import type { Review, Submission } from '@/lib/tauri-bindings'

export function overallOf(
  s: Submission,
  reviews: Review[]
): { score: number | null; max: number | null } {
  if (s.overall !== null) return { score: s.overall, max: s.overallMax }
  const score = reviews.find(isMeta)?.score ?? null
  return { score, max: s.overallMax ?? (score === null ? null : s.scoreMax) }
}
