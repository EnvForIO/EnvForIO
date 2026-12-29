/** "Conferences 2, journals 4"; a kind there is none of is left out. */
import type { TFunction } from 'i18next'
import type { Tally } from './tally'

export function kindsText(
  { conferences, journals }: Pick<Tally, 'conferences' | 'journals'>,
  t: TFunction
): string {
  const text = [
    conferences > 0 && t('submissions.list.conferences', { n: conferences }),
    journals > 0 && t('submissions.list.journals', { n: journals }),
  ]
    .filter(Boolean)
    .join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
