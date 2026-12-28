/**
 * Several names in one line: 'A', 'A and B', or 'A, B and 2 more'.
 */
import type { TFunction } from 'i18next'

export function names(titles: string[], t: TFunction): string {
  const [first = '', second] = titles
  if (second === undefined) return first
  const count = titles.length - 2
  return count === 0
    ? t('names.two', { first, second })
    : t('names.more', { first, second, count })
}
