/**
 * English made strange on purpose, for tests: every text has accents, is a
 * third longer and stands in ⟦ ⟧. What is plain on the screen did not go
 * through i18n; what is cut off does not leave room for other languages.
 * Placeholders and `<tags>` stay as they are.
 */
const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const ACCENTED = 'ȧƀƈḓḗƒɠħīĵķŀḿƞǿƥɋřşŧŭṽẇẋẏẑȦƁƇḒḖƑƓĦĪĴĶĿḾȠǾƤɊŘŞŦŬṼẆẊẎẐ'
const LONGER = 0.35 // of the letters; German and Finnish need about as much

const letters = [...ACCENTED]
const accented = (text: string) =>
  [...text].map(c => letters[PLAIN.indexOf(c)] ?? c).join('')

export function pseudoText(text: string): string {
  // Placeholders and tags stand at the odd places.
  const parts = text.split(/(\{\{.*?\}\}|<\/?\w+>)/)
  const length = parts.filter((_, i) => i % 2 === 0).join('').length
  // In words, so that a long text still breaks into lines.
  const more = '~'
    .repeat(Math.ceil(length * LONGER))
    .replace(/~{7}(?=~)/g, '$& ')
  return `⟦${parts.map((part, i) => (i % 2 ? part : accented(part))).join('')}${more}⟧`
}

export const pseudo = (texts: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [
      key,
      // Not a text but what stands between two of them.
      key.startsWith('list.') ? text : pseudoText(text),
    ])
  )
