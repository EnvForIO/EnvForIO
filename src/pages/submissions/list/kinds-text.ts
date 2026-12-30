/** "Conferences 2, journals 4"; a kind there is none of is left out. */
import { inRow, startBig } from '@/i18n/words'
import type { TFunction } from 'i18next'
import type { Tally } from './tally'

export function kindsText(
  { conferences, journals }: Pick<Tally, 'conferences' | 'journals'>,
  t: TFunction
): string {
  const text = inRow(
    conferences > 0 && t('submissions.list.conferences', { n: conferences }),
    journals > 0 && t('submissions.list.journals', { n: journals })
  )
  return startBig(text)
}
