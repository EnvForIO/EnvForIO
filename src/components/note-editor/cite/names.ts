/**
 * Papers as a text names them: "Rivera et al., 2025", and the entry in the
 * list of references. After APA, https://apastyle.apa.org, in English, and as
 * Chinese and Japanese papers do for names in their characters. Names come as "Given Family", as Zotero has them.
 */
import type { CitedPaper } from '@/lib/tauri-bindings'

const HAN_NAME =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}·・ー\s]+$/u
const MOST_LISTED = 8 // authors in the list of references

/** The family name, with "van den"; a Chinese name whole, family name first;
 *  an organisation (`isWhole`) as it is. */
export function familyName(name: string, isWhole = false): string {
  if (isWhole) return name
  const words = name.trim().split(/\s+/)
  const last = words.at(-1) ?? ''
  if (HAN_NAME.test(name)) return last + words.slice(0, -1).join('')
  let first = words.length - 1
  while (first > 1 && /^\p{Ll}/u.test(words[first - 1] ?? '')) first--
  return words.slice(first).join(' ')
}

/** "Rivera, M. L.": the family name and the first letters of the others. */
function listedName(name: string, isWhole: boolean): string {
  const family = familyName(name, isWhole)
  if (isWhole || HAN_NAME.test(name)) return family
  const given = name.trim().slice(0, -family.length).trim()
  const letters = given
    .split(/\s+/)
    .filter(Boolean)
    .map(word =>
      word
        .split('-')
        .map(part => `${[...part][0] ?? ''}.`)
        .join('-')
    )
  return letters.length > 0 ? `${family}, ${letters.join(' ')}` : family
}

type Named = Pick<CitedPaper, 'authors' | 'wholeNames' | 'title' | 'year'>

/** How names are joined that are all in Chinese or Japanese characters. */
const CHINESE = { and: '和', others: '等' }
const JAPANESE = { and: 'と', others: 'ほか' }
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u

/** Goes by the paper, not by the interface: its names that are `shown`, and
 *  kana in its title or in any name for Japanese. Null: as in English. */
function joining(shown: readonly string[], { authors, title }: Named) {
  if (!shown.every(name => HAN_NAME.test(name))) return null
  return [title, ...authors].some(text => KANA.test(text)) ? JAPANESE : CHINESE
}

/** Without authors a paper goes by the start of its title. `inBrackets`:
 *  "陈晓明 等, 2023", as Chinese papers set it, but "陈晓明等 (2023)". */
export function shortNames(paper: Named, inBrackets = false): string {
  const { authors, wholeNames, title } = paper
  const short = (name: string) => familyName(name, wholeNames.includes(name))
  const [first, second] = authors
  if (first === undefined) {
    const words = title.split(/\s+/)
    return words.length > 5 ? `${words.slice(0, 5).join(' ')}…` : title
  }
  if (second === undefined) return short(first)
  if (authors.length > 2) {
    const han = joining([first], paper)
    if (!han) return `${short(first)} et al.`
    return `${short(first)}${inBrackets ? ' ' : ''}${han.others}`
  }
  const and = joining([first, second], paper)?.and ?? ' and '
  return `${short(first)}${and}${short(second)}`
}

export const yearOf = ({ year }: Named, letter = '') =>
  year === null ? 'n.d.' : `${year}${letter}`

export function listedNames(paper: Named): string {
  const { authors, wholeNames } = paper
  const names = authors.map(name => listedName(name, wholeNames.includes(name)))
  const last = names.at(-1) ?? ''
  if (names.length < 2) return last
  const isLong = names.length > MOST_LISTED
  const first = names.slice(0, MOST_LISTED - 2)
  const han = joining(authors, paper)
  if (han) return isLong ? `${first.join('、')}${han.others}` : names.join('、')
  if (isLong) return `${first.join(', ')}, … ${last}`
  return `${names.slice(0, -1).join(', ')}, & ${last}`
}

/**
 * "a", "b" for papers that would look the same, "Li, 2025" twice, in the
 * order of the list; by `reference`.
 */
export function yearLetters(
  sorted: readonly CitedPaper[]
): Map<string, string> {
  const alike = new Map<string, string[]>()
  for (const paper of sorted) {
    if (paper.year === null) continue
    const looks = `${shortNames(paper)}\n${paper.year}`
    const all = alike.get(looks) ?? []
    if (!all.includes(paper.reference)) all.push(paper.reference)
    alike.set(looks, all)
  }
  const letters = new Map<string, string>()
  for (const all of alike.values())
    if (all.length > 1)
      all.forEach((reference, i) =>
        letters.set(reference, String.fromCharCode(97 + (i % 26)))
      )
  return letters
}
