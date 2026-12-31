/**
 * What is looked for, and where it is in a text.
 *
 * "Whole words" asks for a border at each end. Chinese and Japanese have no
 * spaces, so their signs are a border themselves: 模型 is also found in 大模型,
 * and "Dice" in 用Dice计算 but not in "Dices".
 */
export interface Query {
  text: string
  isCase: boolean
  isWhole: boolean
}

export interface Range {
  from: number
  to: number
}

const UNSPACED = String.raw`[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30fc]`
const LETTER = String.raw`(?!${UNSPACED})[\p{L}\p{M}\p{N}_]`
const startsWord = new RegExp(`^${LETTER}`, 'u')
const endsWord = new RegExp(`${LETTER}$`, 'u')

export function patternOf({ text, isCase, isWhole }: Query): RegExp | null {
  if (text === '') return null
  const signs = text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`)
  const before = isWhole && startsWord.test(text) ? `(?<!${LETTER})` : ''
  const after = isWhole && endsWord.test(text) ? `(?!${LETTER})` : ''
  return new RegExp(before + signs + after, isCase ? 'gu' : 'giu')
}

export function findIn(text: string, query: Query): Range[] {
  const pattern = patternOf(query)
  if (!pattern) return []
  const found: Range[] = []
  for (const { 0: match, index } of text.matchAll(pattern))
    found.push({ from: index, to: index + match.length })
  return found
}
