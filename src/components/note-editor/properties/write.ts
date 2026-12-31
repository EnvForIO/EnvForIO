/**
 * Changes of one property, as changes of the text. Each touches the lines of
 * that property and no others, and in these only the value: comments, spaces,
 * the quotes and the way a list is written stay as they are.
 */
import type { ChangeSpec, Text } from '@codemirror/state'
import type { Property, Top } from './read'
import { kindOf, type Place, type Scalar, type Style, written } from './scalar'

const change = (from: number, to: number, insert: string): ChangeSpec => ({
  from,
  to,
  insert,
})

/** The value of a property that has one or none. `style`: the quotes it had
 *  when one began to write; else a value that needs some for a moment would
 *  keep them. */
export function setValue(
  doc: Text,
  { value }: Property,
  text: string,
  style: Style = value.style
): ChangeSpec {
  const insert = text === '' && style === 'plain' ? '' : written(text, style)
  const isJoined = doc.sliceString(value.from - 1, value.from) === ':'
  const space = isJoined && insert !== '' ? ' ' : ''
  // Before a comment.
  const isFollowed =
    value.to < doc.length && !/\s/.test(doc.sliceString(value.to, value.to + 1))
  const gap = isFollowed && insert !== '' ? ' ' : ''
  return change(value.from, value.to, space + insert + gap)
}

export function setChecked(doc: Text, { value }: Property, on: boolean) {
  const { from, to } = value
  const word = String(on)
  const old = doc.sliceString(from, to)
  // As the other ones are written: True, TRUE.
  const isUpper = old.length > 1 && old === old.toUpperCase()
  const isCapital = /^[TF]/.test(old)
  const said = isUpper
    ? word.toUpperCase()
    : isCapital
      ? word.charAt(0).toUpperCase() + word.slice(1)
      : word
  const space = doc.sliceString(from - 1, from) === ':' ? ' ' : ''
  return change(from, to, space + said)
}

// ---------------------------------------------------------------------------
// Lists

const placeOf = ({ shape }: Property): Place =>
  shape === 'flow' ? 'flow' : 'line'

export const setItem = (
  property: Property,
  { from, to, style }: Scalar,
  text: string,
  asStyle: Style = style
): ChangeSpec => change(from, to, written(text, asStyle, placeOf(property)))

/** `texts` for a property with no list yet: `[a, b]` where a value was, and a
 *  line for each where there was none, as Obsidian writes them. */
export function makeList(
  doc: Text,
  property: Property,
  texts: readonly string[]
): ChangeSpec {
  if (property.kind === 'empty' && property.value.text === '') {
    const line = doc.lineAt(property.from)
    const lines = texts.map(text => `\n  - ${written(text)}`)
    return change(line.to, line.to, lines.join(''))
  }
  const items = texts.map(text => written(text, 'plain', 'flow'))
  return change(property.value.from, property.value.to, `[${items.join(', ')}]`)
}

export function addItem(
  doc: Text,
  property: Property,
  text: string
): ChangeSpec {
  const { items, shape, value } = property
  const last = items.at(-1)
  if (shape === null) return makeList(doc, property, [text])
  if (shape === 'flow') {
    const insert = written(text, 'plain', 'flow')
    if (last) return change(last.to, last.to, `, ${insert}`)
    return change(value.from + 1, value.to - 1, insert)
  }
  if (!last) return makeList(doc, property, [text])
  const line = doc.lineAt(last.from)
  const sign = line.text.slice(0, last.from - line.from)
  return change(line.to, line.to, `\n${sign}${written(text)}`)
}

export function removeItem(
  doc: Text,
  { items, shape }: Property,
  index: number
): ChangeSpec | null {
  const item = items[index]
  if (!item) return null
  if (shape === 'lines') {
    const line = doc.lineAt(item.from)
    return change(line.from - 1, line.to, '')
  }
  const next = items[index + 1]
  const last = items[index - 1]
  if (next) return change(item.from, next.from, '')
  return change(last?.to ?? item.from, item.to, '')
}

/** For a value that is to be a text whatever it looks like. */
export const asText = (text: string): string => {
  const plain = written(text)
  const kind = kindOf({ from: 0, to: 0, text: plain, style: 'plain' })
  return plain !== text || kind === 'text' ? plain : written(text, 'double')
}

// ---------------------------------------------------------------------------
// Whole properties

export const rename = ({ name }: Property, text: string): ChangeSpec =>
  change(name.from, name.to, written(text, name.style, 'name'))

/** Its lines, and with the last one the lines of `---`. */
export function remove(doc: Text, top: Top, property: Property): ChangeSpec {
  const isLast = top.properties.length === 1
  const others =
    doc.sliceString(top.start, property.from) +
    doc.sliceString(property.to, top.close)
  if (isLast && others.trim() === '')
    return change(0, Math.min(top.to + 1, doc.length), '')
  return change(property.from, property.to + 1, '')
}

/** A new one below the others. The first one makes the lines of `---`, or
 *  takes the one that was just typed. */
export function add(
  doc: Text,
  top: Top | null,
  name: string,
  value = ''
): ChangeSpec {
  const line = `${written(name, 'plain', 'name')}:${value === '' ? '' : ` ${value}`}\n`
  if (top) {
    const last = top.properties.at(-1)
    const at = last ? last.to + 1 : top.close
    return change(at, at, line)
  }
  const isBegun = doc.line(1).text.trimEnd() === '---'
  if (!isBegun) return change(0, 0, `---\n${line}---\n`)
  const { to } = doc.line(1)
  return doc.lines === 1
    ? change(to, to, `\n${line}---\n`)
    : change(to + 1, to + 1, `${line}---\n`)
}
