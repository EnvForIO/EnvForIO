/**
 * The properties of a note, each with the lines it has. This is no YAML
 * parser: it finds where each property begins and ends, which the lines that
 * are not indented say, and reads the simple values. A value it does not know
 * for sure is `source`, shown as it stands. Where even the lines are in doubt
 * (`isSure`), all of it is only text.
 */
import type { Text } from '@codemirror/state'
import {
  firstScalar,
  kindOf,
  readScalar,
  type Scalar,
  type ScalarKind,
} from './scalar'
import { topOf, type TopRange } from './top'

export type Kind = ScalarKind | 'list' | 'source'

export interface Property {
  name: Scalar
  kind: Kind
  /** From its name to the end of the last line of its value. */
  from: number
  to: number
  /** The value on the line of the name; an empty one where it would go. */
  value: Scalar
  items: readonly Scalar[]
  /** How a list is written: `[a, b]`, or a line for each. */
  shape: 'flow' | 'lines' | null
}

export interface Top extends TopRange {
  properties: readonly Property[]
  isSure: boolean
}

interface Line {
  from: number
  text: string
}

const PLAIN_NAME =
  /^([^\s[\]{}#&*!|>'"%@`,?:-](?:[^:#]|:(?=\S)|(?<=\S)#)*?)[ \t]*:(?=\s|$)/
const QUOTED_NAME = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')[ \t]*:(?=\s|$)/

function nameOf({ from, text }: Line) {
  const found = PLAIN_NAME.exec(text) ?? QUOTED_NAME.exec(text)
  const name = found?.[1] && readScalar(found[1], from, 'name')
  return name ? { name, rest: found[0].length } : null
}

/** Whether every quote and bracket a value opens is closed in it. */
function isClosed(source: string): boolean {
  let depth = 0
  let rest = source
  while (rest !== '') {
    const quoted = /^(?:"(?:[^"\\]|\\[\s\S])*"|'(?:[^']|'')*')/.exec(rest)
    if (/^["']/.test(rest) && !quoted) return false
    if (/^[[{]/.test(rest)) depth++
    if (/^[\]}]/.test(rest)) depth--
    const comment = /^\s#.*/.exec(rest)
    rest = rest.slice(quoted?.[0].length ?? comment?.[0].length ?? 1)
    // Within a word a quote is a sign like any other.
    rest = rest.replace(/^[^\s"'[\]{},][^\s[\]{},]*/, '')
    if (depth === 0) return true
  }
  return false
}

/** `[a, "b, c"]`, on one line and without lists in it. */
function flowItems(source: string, at: number): Scalar[] | null {
  const inner = /^\[(.*)\](?=\s*$|\s+#)/.exec(source)?.[1]
  if (inner === undefined) return null
  const items: Scalar[] = []
  const piece = /\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]*?)\s*(,|$)/y
  if (inner.trim() === '') return items
  while (piece.lastIndex < inner.length) {
    const start = piece.lastIndex
    const found = piece.exec(inner)
    if (!found) return null
    const [whole, text = '', comma] = found
    // One comma may stand at the end.
    if (text === '' && comma === '' && items.length > 0) break
    const from = at + 1 + start + whole.indexOf(text)
    const item = readScalar(text, from, 'flow')
    if (!item) return null
    items.push(item)
  }
  return items
}

/** The lines `- a` below a name. */
function lineItems(lines: readonly Line[]): Scalar[] | null {
  const items: Scalar[] = []
  let indent: string | undefined
  for (const { from, text } of lines) {
    if (text.trim() === '' || /^\s*#/.test(text)) continue
    const [, before, sign] = /^( *)(- +)\S/.exec(text) ?? []
    if (before === undefined || sign === undefined) return null
    indent ??= before
    if (before !== indent) return null
    const start = before.length + sign.length
    const item = firstScalar(text.slice(start), from + start)
    if (!item) return null
    items.push(item)
  }
  return items
}

function readProperty(lines: readonly Line[]): Property | null {
  const [first, ...below] = lines
  const named = first && nameOf(first)
  if (!named) return null
  const { name, rest } = named
  const gap = /^\s*/.exec(first.text.slice(rest))?.[0].length ?? 0
  const source = first.text.slice(rest + gap)
  const last = lines.filter(({ text }) => text.trim() !== '').at(-1) ?? first
  const property: Property = {
    name,
    kind: 'source',
    from: first.from,
    to: last.from + last.text.length,
    value: { from: 0, to: 0, text: '', style: 'plain' },
    items: [],
    shape: null,
  }
  const hasValue = source !== '' && !source.startsWith('#')
  const at = first.from + rest + (hasValue ? gap : Math.min(gap, 1))
  property.value.from = property.value.to = at
  const isAlone = below.every(({ text }) => /^\s*(?:#|$)/.test(text))
  if (!hasValue && isAlone) return { ...property, kind: 'empty' }
  if (!hasValue) {
    const items = lineItems(below)
    return items
      ? { ...property, kind: 'list', items, shape: 'lines' }
      : property
  }
  const text = [source, ...below.map(line => line.text)].join('\n')
  if (/^["'[{]/.test(source) && !isClosed(text)) return null
  if (!isAlone) return property
  if (source.startsWith('[')) {
    const items = flowItems(source, at)
    const to = at + (/^\[.*\]/.exec(source)?.[0].length ?? 0)
    const value = { ...property.value, to }
    return items
      ? { ...property, kind: 'list', value, items, shape: 'flow' }
      : property
  }
  const value = firstScalar(source, at)
  const kind = value && kindOf(value)
  return value && kind ? { ...property, kind, value } : property
}

function readTop(doc: Text, range: TopRange): Top {
  const properties: Property[] = []
  const unsure = { ...range, properties, isSure: false }
  const groups: Line[][] = []
  let from = range.start
  for (const text of doc
    .sliceString(from, range.close)
    .split('\n')
    .slice(0, -1)) {
    const line = { from, text }
    from += text.length + 1
    const isBetween = text.trim() === '' || text.startsWith('#')
    const goesOn = isBetween || /^(?:\s|-(?:\s|$))/.test(text)
    if (!goesOn) groups.push([line])
    else if (groups.length > 0) groups.at(-1)?.push(line)
    else if (!isBetween) return unsure
    if (/^ *\t/.test(text) && text.trim() !== '') return unsure
  }
  const names = new Set<string>()
  for (const group of groups) {
    // A comment that is not indented belongs to what comes next.
    while (/^(?:#|\s*$)/.test(group.at(-1)?.text ?? 'x')) group.pop()
    const property = readProperty(group)
    if (!property || names.has(property.name.text)) return unsure
    names.add(property.name.text)
    properties.push(property)
  }
  return { ...unsure, isSure: true }
}

const known = new WeakMap<Text, Top | null>()

export function propertiesOf(doc: Text): Top | null {
  const before = known.get(doc)
  if (before !== undefined) return before
  const range = topOf(doc)
  const top = range && readTop(doc, range)
  known.set(doc, top)
  return top
}
