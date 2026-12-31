/**
 * Decides whether what was just typed completes a shortcut. Pure text in,
 * text out: `before` is the formula from its opening dollar to the cursor,
 * the last typed character included.
 */
import { innermost, inScript } from './brackets'
import { ENDINGS, FRACTION, GREEK, SIGNS, WORDS } from './shortcuts'

export interface Expansion {
  /** How many characters before the cursor it replaces. */
  eat: number
  /** The replacement, with □ for every empty place. */
  insert: string
}

/** Signs, longest first, so a longer one is never cut short by its tail. */
const signs = Object.keys(SIGNS).sort((a, b) => b.length - a.length)

const COMMAND = /(?<!\\)(?:\\\\)*(\\[a-zA-Z]+)$/

/** `sum` in \sum is not a word on its own, nor is the `int` of "point". */
const inWord = (rest: string) => /[a-zA-Z\\]$/.test(rest)

/** Commands whose braces hold words or names, not mathematics. */
const TEXT_COMMAND =
  /\\(?:text\w*|(?:short)?intertext|mathrm|mathsf|mathtt|operatorname\*?|mbox|begin|end|tag|label|(?:eq)?ref|color)\s*$/

/** Whether the cursor is in the braces of \text{...} and the like. */
export function inTextCommand(before: string): boolean {
  let depth = 0
  for (let i = before.length - 1; i >= 0; i--) {
    if (before[i - 1] === '\\') continue // \{ and \} are signs
    if (before[i] === '}') depth++
    else if (before[i] === '{' && depth > 0) depth--
    else if (before[i] === '{' && TEXT_COMMAND.test(before.slice(0, i)))
      return true
  }
  return false
}

const OPENER: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

/** Where the group closed by the last character starts, or -1. */
function groupStart(text: string): number {
  const close = text.at(-1) ?? ''
  const open = OPENER[close]
  let depth = 0
  for (let i = text.length - 1; i >= 0 && open; i--) {
    if (text[i] === close) depth++
    else if (text[i] === open && --depth === 0) return i
  }
  return -1
}

/** The start of the single thing before the cursor: x, \alpha, \vec{x}, 2. */
function atomStart(text: string): number {
  const command = COMMAND.exec(text)?.[1]
  if (command) return text.length - command.length
  if (/[a-zA-Z0-9]$/.test(text)) return text.length - 1
  const group = groupStart(text)
  if (group < 0) return text.length
  // \frac{a}{b} is one thing: take in earlier groups, then the command.
  if (text[group - 1] === '}') return atomStart(text.slice(0, group))
  // x_{i} too: a hat on it goes over the whole.
  if (/[_^]/.test(text[group - 1] ?? ''))
    return atomStart(text.slice(0, group - 1))
  const owner = COMMAND.exec(text.slice(0, group))?.[1]
  return text[group] === '{' && owner ? group - owner.length : group
}

/** Whether the text ends in a finished Greek letter. */
function isGreek(text: string): boolean {
  const command = COMMAND.exec(text)?.[1]
  return command !== undefined && Object.values(GREEK).includes(command)
}

/** The start of the term before the cursor: 2x^{2}, (a+b), \alpha_{i} y. */
function termStart(text: string): number {
  let start = text.length
  while (start > 0) {
    const rest = text.slice(0, start)
    let next = atomStart(rest)
    if (next === start && /[_^.!']$/.test(rest)) next = start - 1
    // "\alpha x" is one term: the space only ends the command.
    const spaced = start < text.length && rest.endsWith(' ')
    if (next === start && spaced && isGreek(rest.trimEnd())) next = start - 1
    if (next === start) break
    start = next
  }
  return start
}

function fraction(rest: string): Expansion {
  // In x_// the fraction is the script.
  const start = /[_^]$/.test(rest) ? rest.length : termStart(rest)
  let term = rest.slice(start)
  // The fraction bar groups by itself, so (a+b)// drops the brackets.
  if (term.startsWith('(') && groupStart(term) === 0) term = term.slice(1, -1)
  return {
    eat: rest.length - start,
    insert: FRACTION.replace('■', () => term || '□'),
  }
}

function ending(word: string, rest: string): Expansion | null {
  const template = ENDINGS[word] ?? ''
  // The space in "\alpha hat" was only there to end the command.
  const text = COMMAND.test(rest.trimEnd()) ? rest.trimEnd() : rest
  const start = atomStart(text)
  if (start === text.length) return null
  return {
    eat: rest.length - start,
    insert: template.replace('■', () => text.slice(start)),
  }
}

/** Whether a ";" here only separates, as in f(x;a) and p_{x;a}. */
function separates(rest: string): boolean {
  const within = /[([]/.test(innermost(rest)?.sign ?? '') || inScript(rest)
  return within && /[\w)\]}'|]$/.test(rest)
}

function match(before: string): Expansion | null {
  const greek = GREEK[before.at(-1) ?? '']
  if (greek && /(?<!\\);.$/.test(before) && !separates(before.slice(0, -2)))
    return { eat: 2, insert: greek }

  if (before.endsWith('//')) {
    const found = fraction(before.slice(0, -2))
    return { ...found, eat: found.eat + 2 }
  }

  const sign = signs.find(s => before.endsWith(s))
  if (sign) {
    const rest = before.slice(0, -sign.length)
    // f^{**} is a name, not a product.
    const star = sign === '**' && (inScript(rest) || /[_^]$/.test(rest))
    return star || rest.endsWith('\\')
      ? null
      : { eat: sign.length, insert: SIGNS[sign] ?? '' }
  }

  const script = inScript(before)
  const letters = /[a-zA-Z]+$/.exec(before)?.[0] ?? ''
  for (let n = 2; n <= Math.min(letters.length, 5); n++) {
    const word = before.slice(-n)
    const rest = before.slice(0, -n)
    const own = Object.hasOwn(WORDS, word) ? WORDS[word] : undefined
    const named = script && word !== 'oo' && !rest.endsWith(' ')
    if (own && !named && !inWord(rest)) return { eat: n, insert: own }
    if (!script && Object.hasOwn(ENDINGS, word)) {
      // Still typing a command, such as \bar or \widehat, is not an ending.
      if (COMMAND.test(before) && !isGreek(rest)) continue
      const found = ending(word, rest)
      if (found) return { ...found, eat: found.eat + n }
    }
  }
  return null
}

export function expand(before: string): Expansion | null {
  const found = inTextCommand(before) ? null : match(before)
  // A script of more than one piece needs braces: x_\frac{a}{b} is an error.
  const script = /[_^]$/.test(before.slice(0, -(found?.eat ?? 0)))
  if (!found || !script || !found.insert.includes('{')) return found
  return { ...found, insert: `{${found.insert.replace(/□$/, '')}}□` }
}

/** Splits a template into its text and where its empty places are. */
export function places(template: string): { text: string; at: number[] } {
  const parts = template.split('□')
  const at: number[] = []
  let length = 0
  for (const part of parts.slice(0, -1)) at.push((length += part.length))
  return { text: parts.join(''), at }
}
