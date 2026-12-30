/** A paper's scores in words: the average, and each reviewer's for the tip. */
import { inRow, inSentences } from '@/i18n/words'
import type { TFunction } from 'i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { decisionText } from '../words'

/** "6.3"; null: no review has a score. */
export const averageText = (s: Submission): string | null =>
  s.average === null ? null : s.average.toFixed(1)

/** "Reviewer 1: 6, Reviewer 2: 5, was 4. Overall 3.5 of 5. Decision: Major
 *  revision" */
export function scoresText(s: Submission, t: TFunction): string | null {
  const each = s.scores.map(({ reviewer, score, before }) =>
    before === null || before === score
      ? t('submissions.list.score', { reviewer, score })
      : t('submissions.list.scoreWas', { reviewer, score, before })
  )
  const overall =
    s.overall === null
      ? null
      : s.overallMax === null
        ? t('submissions.list.overall', { score: s.overall })
        : t('submissions.list.overallOf', {
            score: s.overall,
            max: s.overallMax,
          })
  const decision = decisionText(s)
  const last = decision && t('submissions.list.lastDecision', { decision })
  return inSentences(inRow(...each), overall, last) || null
}
