/**
 * What languages do differently between words: the sign between the parts of
 * a list, and big and small first letters.
 */
import i18n from './config'

/** 'A, B', 'A，B', 'A、B': facts in one line, without those that are empty.
 *  For facts beside each other, never to build a sentence. */
export const inRow = (
  ...parts: (string | number | false | null | undefined)[]
): string =>
  parts.filter(part => part || part === 0).join(i18n.t('list.separator'))

// Only English changes letters: "Oral" of a venue stays so in "已接收，Oral".
const hasCases = () => i18n.language.startsWith('en')

/** For the middle of a sentence. "ORCID form" and "GPU 2" stay. */
export const startSmall = (text: string): string =>
  hasCases() && /^\p{Lu}(?!\p{Lu})/u.test(text)
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text

/** For its beginning. */
export const startBig = (text: string): string =>
  hasCases() ? text.charAt(0).toUpperCase() + text.slice(1) : text

/** Whole sentences after each other, given without their last point. */
export const inSentences = (
  ...parts: (string | false | null | undefined)[]
): string => parts.filter(Boolean).join(i18n.t('list.nextSentence'))

/** 12345 as '12,345'. In a text of `locales/`: "{{count, number}}". */
export const counted = (n: number): string =>
  new Intl.NumberFormat(i18n.language).format(n)
