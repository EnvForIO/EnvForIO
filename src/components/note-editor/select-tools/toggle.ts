/**
 * Bold, italic and marked text on and off, for a piece of one paragraph.
 *
 * Signs cannot stand anywhere: not in the middle of a formula or an address,
 * not beside a space, not across other signs. So the ways to write what is
 * wanted are tried from the simplest on, and the first one that looks right,
 * letter by letter, is taken. When a selection ends within other signs, the
 * new ones go around those as a whole.
 */
import { type Kind, KINDS, type Looks, looksOf, type Span } from './looks'

export interface TextEdit {
  from: number
  to: number
  insert: string
}

interface Range {
  from: number
  to: number
}

export function applied(text: string, edits: readonly TextEdit[]): string {
  let made = ''
  let at = 0
  for (const { from, to, insert } of edits) {
    made += text.slice(at, from) + insert
    at = to
  }
  return made + text.slice(at)
}

/** In order, and as one where they meet. */
function tidy(edits: readonly TextEdit[]): TextEdit[] {
  const sorted = edits
    .map((edit, i) => ({ ...edit, i }))
    .sort((a, b) => a.from - b.from || a.to - b.to || a.i - b.i)
  const made: TextEdit[] = []
  for (const { from, to, insert } of sorted) {
    const last = made.at(-1)
    if (last && from <= last.to) {
      last.to = Math.max(last.to, to)
      last.insert += insert
    } else made.push({ from, to, insert })
  }
  return made
}

function trimmed(text: string, { from, to }: Range): Range {
  while (from < to && /\s/.test(text.charAt(from))) from++
  while (to > from && /\s/.test(text.charAt(to - 1))) to--
  return { from, to }
}

/** Grown over every formula, link or code it only touches a part of. */
function overWholes(looks: Looks, range: Range, kinds = /./): Range {
  let { from, to } = range
  for (const whole of looks.wholes) {
    const isCut =
      whole.from < to &&
      whole.to > from &&
      !(whole.from >= from && whole.to <= to)
    // Within the text of a link signs are fine.
    const isInside = whole.name === 'Link' && whole.from < from && whole.to > to
    if (isCut && !isInside && kinds.test(whole.name)) {
      from = Math.min(from, whole.from)
      to = Math.max(to, whole.to)
    }
  }
  return { from, to }
}

/** Grown over the signs of others, where it reaches the end of their text. */
function overSigns(spans: readonly Span[], range: Range, all: boolean): Range {
  let { from, to } = range
  for (let isDone = false; !isDone;) {
    isDone = true
    for (const span of spans) {
      const isCut = from > span.from === to < span.to // both or none: inside
      const starts = from === span.start && to > span.end
      const ends = to === span.end && from < span.start
      const isWhole = from === span.start && to === span.end
      const crosses = !isCut && from < span.to && to > span.from
      if (!(starts || ends || isWhole || (all && crosses))) continue
      if (from <= span.from && to >= span.to) continue
      from = Math.min(from, span.from)
      to = Math.max(to, span.to)
      isDone = false
    }
  }
  return { from, to }
}

const signsOf = (span: Span): TextEdit[] => [
  { from: span.from, to: span.start, insert: '' },
  { from: span.end, to: span.to, insert: '' },
]

function around(text: string, range: Range, sign: string): TextEdit[] {
  const { from, to } = trimmed(text, range)
  if (from >= to) return []
  return [
    { from, to: from, insert: sign },
    { from: to, to, insert: sign },
  ]
}

export function isOn(looks: Looks, range: Range, kind: Kind): boolean {
  const letter = KINDS[kind].node.charAt(0)
  const inside = looks.letters.filter(
    l => l.at >= range.from && l.at < range.to && /\S/.test(l.letter)
  )
  return inside.length > 0 && inside.every(l => l.look.includes(letter))
}

/** What to change in `text`, or null if there is no way to write it. */
export function toggled(
  text: string,
  range: Range,
  kind: Kind
): TextEdit[] | null {
  const looks = looksOf(text)
  const picked = overWholes(looks, trimmed(text, range))
  if (picked.from >= picked.to) return null
  const { node, sign } = KINDS[kind]
  const letter = node.charAt(0)
  const off = isOn(looks, picked, kind)
  const own = looks.spans.filter(
    s => s.kind === kind && s.from <= picked.to && s.to >= picked.from
  )
  const others = looks.spans.filter(s => s.kind !== kind)
  const removed = own.flatMap(signsOf)

  const ways: { edits: TextEdit[]; range: Range }[] = []
  for (const all of [false, true]) {
    for (const signs of [picked, overSigns(others, picked, all)]) {
      if (off) {
        // What stays bold on either side, if it is more than signs.
        const keep = (from: number, to: number) =>
          looks.letters.some(l => l.at >= from && l.at < to)
            ? around(text, { from, to }, sign)
            : []
        const rest = own.flatMap(span => [
          ...keep(span.start, signs.from),
          ...keep(signs.to, span.end),
        ])
        ways.push({ edits: tidy([...removed, ...rest]), range: signs })
      } else {
        const from = Math.min(signs.from, ...own.map(s => s.start))
        const to = Math.max(signs.to, ...own.map(s => s.end))
        const grown = overSigns(others, { from, to }, all)
        for (const range of [{ from, to }, grown])
          ways.push({
            edits: tidy([...removed, ...around(text, range, sign)]),
            range: signs,
          })
      }
    }
  }

  // The letters of the selection as wanted, and all others as they were.
  const looksRight = (edits: TextEdit[], range: Range) => {
    const now = looksOf(applied(text, edits)).letters
    return (
      now.length === looks.letters.length &&
      looks.letters.every((was, i) => {
        const is = now[i]
        if (is?.letter !== was.letter) return false
        if (/\s/.test(was.letter)) return true
        const isPicked = was.at >= range.from && was.at < range.to
        const rest = was.look.replaceAll(letter, '')
        const want = isPicked
          ? off
            ? rest
            : [...rest, letter].sort().join('')
          : was.look
        return is.look === want
      })
    )
  }
  return (
    ways.find(way => way.edits.length > 0 && looksRight(way.edits, way.range))
      ?.edits ?? null
  )
}

/** `$$`, `\(` and `\[` are two signs, `$` is one. */
const markSize = (text: string, at: number) =>
  /^(?:\$\$|\\)/.test(text.slice(at, at + 2)) ? 2 : 1

/** The dollars of a formula around the text, or away from it. */
export function toggledFormula(text: string, range: Range): TextEdit[] | null {
  const looks = looksOf(text)
  const picked = trimmed(text, range)
  if (picked.from >= picked.to) return null
  const formulas = looks.wholes.filter(whole => whole.name === 'InlineMath')
  const inside = formulas.find(
    ({ from, to }) => from <= picked.from && to >= picked.to
  )
  if (inside) {
    const { from, to } = inside
    const size = markSize(text, from)
    return [
      { from, to: from + size, insert: '' },
      { from: to - size, to, insert: '' },
    ]
  }
  // In a formula neither dollars nor stars are signs for how it looks.
  const signs = looks.spans.filter(
    span => span.from < picked.to && span.to > picked.from
  )
  let { from, to } = overWholes(looks, picked)
  for (const span of signs) {
    from = Math.min(from, span.from)
    to = Math.max(to, span.to)
  }
  const hidden = signs.flatMap(signsOf)
  const tex = tidy([
    ...hidden,
    ...formulas
      .filter(f => f.from >= from && f.to <= to)
      .flatMap(f => {
        const size = markSize(text, f.from)
        return [
          { from: f.from, to: f.from + size, insert: '' },
          { from: f.to - size, to: f.to, insert: '' },
        ]
      }),
  ])
  const inner = applied(text, [
    { from: 0, to: from, insert: '' },
    ...tex,
    { from: to, to: text.length, insert: '' },
  ]).trim()
  const edits = [{ from, to, insert: `$${inner}$` }]
  const made = looksOf(applied(text, edits)).wholes
  const isFormula = made.some(
    whole =>
      whole.name === 'InlineMath' &&
      whole.from === from &&
      whole.to === from + inner.length + 2
  )
  return isFormula ? edits : null
}

/** Letters as they read, without the signs: the name for a link. */
export const readText = (text: string, range: Range): string =>
  looksOf(text)
    .letters.filter(({ at }) => at >= range.from && at < range.to)
    .map(({ letter }) => letter)
    .join('')
    .trim()

/** A link around the text, or the text of the one that is there. */
export function toggledLink(
  text: string,
  range: Range,
  target: string | null
): TextEdit[] | null {
  const looks = looksOf(text)
  const picked = trimmed(text, range)
  const link = looks.wholes.find(
    ({ from, to, name }) =>
      /Link/.test(name) && from <= picked.from && to >= picked.to
  )
  if (target === null) {
    if (!link) return null
    const source = text.slice(link.from, link.to)
    const inner = source.startsWith('[[')
      ? (source.slice(2, -2).split('|').pop() ?? '')
      : /^<.*>$/.test(source)
        ? source.slice(1, -1)
        : source.slice(1, source.indexOf(']('))
    return [{ ...link, insert: inner }].map(({ from, to, insert }) => ({
      from,
      to,
      insert,
    }))
  }
  let { from, to } = overWholes(looks, picked)
  for (const span of looks.spans)
    if (
      span.from < to &&
      span.to > from &&
      !(span.from < from && span.to > to)
    ) {
      from = Math.min(from, span.from)
      to = Math.max(to, span.to)
    }
  const name = readText(text, { from, to }).replace(/[[\]|]/g, '')
  const insert = name === target ? `[[${name}]]` : `[[${target}|${name}]]`
  return [{ from, to, insert }]
}
