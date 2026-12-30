/** What the two lines of a paper on the small card say, and the look of its
 *  actions in words. */
import type { TFunction } from 'i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { dayInText } from '@/pages/submissions/words'
import { inRow } from '@/i18n/words'

export const LINK =
  'rounded-sm text-xs whitespace-nowrap text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring'

/** The title, with the venue and the number under it. With titles hidden the
 *  venue comes first; without a number the day it was sent then tells two
 *  papers at one venue apart. */
export const linesOf = (
  s: Submission,
  today: string,
  hidesTitles: boolean,
  t: TFunction
): { first: string; second: string } =>
  hidesTitles
    ? {
        first: s.venue,
        second:
          s.number ||
          t('duo.papers.sent', { day: dayInText(s.submittedOn, today) }),
      }
    : {
        first: s.title,
        second: inRow(s.venue, s.number),
      }
