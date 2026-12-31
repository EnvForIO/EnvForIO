/**
 * Commands that a note defines for its formulas, as a paper does:
 *
 *   \newcommand{\E}[2][]{\mathbb{E}_{#1}[#2]}   \renewcommand, \providecommand
 *   \DeclareMathOperator*{\argmax}{arg\,max}    \def\R{\mathbb{R}}
 *
 * on lines of their own or in a formula. They hold for what comes after them
 * in the note. More forgiving than LaTeX: a command may be defined twice, and
 * the later one counts from there on.
 *
 * A note can come from anyone, so there is a limit to how long a definition
 * is and to how much text it may become (`forKatex`); one that calls itself
 * ends there with a message.
 */
export interface Macro {
  name: string // "\\R"
  args: number
  /** What the first argument is when it is left out, as in `[2][]`. */
  first: string | null
  body: string
}

export type Macros = ReadonlyMap<string, Macro>

export const noMacros: Macros = new Map()

const LONGEST = 2000 // characters of one definition
const MOST = 1000 // definitions in a note
const MOST_TEXT = 40_000 // characters that commands may become in one formula

const HEAD =
  /^\\(?:(?:newcommand|renewcommand|(providecommand)|(DeclareMathOperator))(\*?)|(g?def))(?![a-zA-Z])\s*/
const NAME = /^(?:\{\s*\\([a-zA-Z]+)\s*\}|\\([a-zA-Z]+))/

/** Past spaces and comments. */
function skip(text: string, at: number): number {
  return at + (/^(?:\s|%[^\n]*(?:\n|$))*/.exec(text.slice(at))?.[0].length ?? 0)
}

/** The end of the group that begins at `at`: -1 when it does not end. */
function groupEnd(text: string, at: number): number {
  const open = text[at]
  const close = open === '[' ? ']' : '}'
  let depth = 0
  for (let i = at; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') i++
    else if (c === '%') {
      const end = text.indexOf('\n', i)
      if (end < 0) return -1
      i = end
    } else if (c === open) depth++
    else if (c === close && --depth === 0) return i + 1
  }
  return -1
}

type Read = { macro: Macro; isIfNew: boolean; end: number } | 'open' | null

/** The definition at `at`; 'open' when it goes on behind the text. */
function definitionAt(text: string, at: number): Read {
  const head = HEAD.exec(text.slice(at))
  if (!head) return null
  const [all, provided, operator, star, def] = head
  let i = skip(text, at + all.length)
  if (i === text.length) return 'open'
  const found = NAME.exec(text.slice(i))
  const name = found?.[1] ?? found?.[2]
  if (!found || !name) return null
  i = skip(text, i + found[0].length)
  let args = 0
  let first: string | null = null
  if (def) {
    const signs = /^(?:#\d\s*)*/.exec(text.slice(i))?.[0] ?? ''
    const numbers = signs.replace(/[#\s]/g, '')
    if (!'123456789'.startsWith(numbers)) return null
    args = numbers.length
    i = skip(text, i + signs.length)
  } else if (!operator && text[i] === '[') {
    const count = /^\[\s*([0-9])\s*\]/.exec(text.slice(i))
    if (!count) return null
    args = Number(count[1])
    i = skip(text, i + count[0].length)
    if (text[i] === '[') {
      const end = groupEnd(text, i)
      if (end < 0) return 'open'
      first = text.slice(i + 1, end - 1)
      i = skip(text, end)
    }
  }
  if (i === text.length) return 'open'
  if (text[i] !== '{') return null
  const end = groupEnd(text, i)
  if (end < 0) return 'open'
  const inner = text.slice(i + 1, end - 1).replace(/(?<!\\)%.*(?:\n|$)/g, '')
  const body = operator ? `\\operatorname${star}{${inner}}` : inner
  const macro = { name: `\\${name}`, args, first, body }
  return { macro, isIfNew: provided !== undefined, end }
}

/**
 * How much of `text` are definitions, from its beginning on: 0 when it does
 * not begin with one, -1 when the last one goes on behind the text.
 */
export function definitionsEnd(text: string): number {
  let end = 0
  for (;;) {
    const at = skip(text, end)
    const found = definitionAt(text, at)
    if (found === 'open') return -1
    if (!found) return end
    end = found.end
  }
}

/** Something in the text that begins a definition, for a quick look. */
export const DEFINES =
  /\\(?:(?:new|renew|provide)command|DeclareMathOperator|g?def)(?![a-zA-Z])/

export interface Definition {
  macro: Macro
  isIfNew: boolean
}

/** Takes the definitions out of a formula: what is left, and what they are. */
export function takeDefinitions(tex: string): {
  tex: string
  definitions: Definition[]
} {
  if (!DEFINES.test(tex)) return { tex, definitions: [] }
  const definitions: Definition[] = []
  let rest = ''
  let done = 0
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] === '%') {
      const end = tex.indexOf('\n', i)
      if (end < 0) break
      i = end
      continue
    }
    if (tex[i] !== '\\') continue
    const found = definitionAt(tex, i)
    if (found && found !== 'open') {
      definitions.push(found)
      rest += `${tex.slice(done, i)} `
      done = found.end
      i = done - 1
    } else i++
  }
  return { tex: rest + tex.slice(done), definitions }
}

/** The commands there are after these definitions. */
export function defined(
  before: Macros,
  definitions: readonly Definition[]
): Macros {
  const all = new Map(before)
  for (const { macro, isIfNew } of definitions) {
    if (isIfNew && all.has(macro.name)) continue
    if (all.size < MOST || all.has(macro.name)) all.set(macro.name, macro)
  }
  return all
}

/** Those that `tex` needs, also by way of others, in a fixed order. */
export function usedIn(tex: string, macros: Macros): Macro[] {
  if (macros.size === 0) return []
  const found = new Set<Macro>()
  const look = (text: string) => {
    for (const [name] of text.matchAll(/\\[a-zA-Z]+/g)) {
      const macro = macros.get(name)
      if (!macro || found.has(macro)) continue
      found.add(macro)
      look(macro.body)
      if (macro.first !== null) look(macro.first)
    }
  }
  look(tex)
  return [...found]
}

// ---------------------------------------------------------------------------
// KaTeX's side

/** What KaTeX lets a command do while it is expanded. */
interface Expander {
  stack: unknown[]
  consumeSpaces(): void
  future(): { text: string }
  popToken(): unknown
  pushTokens(tokens: unknown[]): void
  consumeArg(delimiters?: string[]): { tokens: unknown[] }
}

/** KaTeX counts the arguments in the text, so all of them have to be in it. */
function withAll(body: string, args: number): string {
  let text = body
  for (let n = 1; n <= args; n++)
    if (!body.includes(`#${n}`)) text += `\\@firstoftwo{}{#${n}}`
  return text
}

/** `\eqref{eq:a}` that only comes out of a command. */
function reference(say: (label: string) => string) {
  return (expander: object) => {
    const { tokens } = (expander as Expander).consumeArg()
    const label = (tokens as { text: string }[]).map(token => token.text)
    return say(label.reverse().join('').trim())
  }
}

/** "(3)" for `\eqref`, "3" for `\ref`. */
export type Refer = (label: string, inBrackets: boolean) => string

/** The commands as KaTeX's `macros`, for one formula. */
export function forKatex(macros: readonly Macro[], refer: Refer) {
  let spent = 0
  const expand = (macro: Macro) => {
    const body = withAll(macro.body, macro.args)
    return (expander: object) => {
      const cx = expander as Expander
      spent += body.length
      if (
        body.length > LONGEST ||
        spent > MOST_TEXT ||
        cx.stack.length > MOST_TEXT
      )
        throw new Error(`${macro.name} becomes too long`)
      if (macro.first === null || macro.args === 0) return body
      // `\E[x]{f}` or `\E{f}`: the first one in brackets, or left out.
      cx.consumeSpaces()
      if (cx.future().text !== '[') {
        const rest = body.replace(/#(\d)/g, (_, n: string) =>
          n === '1' ? (macro.first ?? '') : `#${Number(n) - 1}`
        )
        return rest
      }
      const open = cx.popToken() as { text: string }
      const { tokens } = cx.consumeArg([']'])
      const token = (text: string) =>
        Object.assign(Object.create(Object.getPrototypeOf(open) as object), {
          ...open,
          text,
        }) as unknown
      cx.pushTokens([token('}'), ...tokens, token('{')])
      return body
    }
  }
  return {
    '\\eqref': reference(label => refer(label, true)),
    '\\ref': reference(label => refer(label, false)),
    ...Object.fromEntries(
      macros.map(macro => [macro.name, expand(macro)] as const)
    ),
  }
}
