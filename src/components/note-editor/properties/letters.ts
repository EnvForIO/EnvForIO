/**
 * A change as the letters that differ. Undo keeps to these: were all of a value
 * replaced with each letter typed, it would put all of an old one back, also
 * beside what another program has written there since.
 */
import type { ChangeSpec, Text } from '@codemirror/state'

export interface Edit {
  from: number
  to: number
  insert: string
}

/** Between the two halves of an emoji. */
const isInside = (text: string, at: number) =>
  /^[\ud800-\udbff][\udc00-\udfff]/.test(text.slice(at - 1, at + 1))

export function letters(doc: Text, { from, to, insert }: Edit): ChangeSpec[] {
  const old = doc.sliceString(from, to)
  if (old === insert) return []
  // Something came around it, such as quotes, or went.
  const at = old === '' ? -1 : insert.indexOf(old)
  if (at >= 0)
    return [
      { from, insert: insert.slice(0, at) },
      { from: to, insert: insert.slice(at + old.length) },
    ].filter(({ insert }) => insert !== '')
  const kept = insert === '' ? -1 : old.indexOf(insert)
  if (kept >= 0)
    return [
      { from, to: from + kept },
      { from: from + kept + insert.length, to },
    ].filter(({ from, to }) => to > from)
  const least = Math.min(old.length, insert.length)
  let start = 0
  while (start < least && old[start] === insert[start]) start++
  if (isInside(old, start) || isInside(insert, start)) start--
  let end = 0
  while (end < least - start && old.at(-1 - end) === insert.at(-1 - end)) end++
  if (isInside(old, old.length - end) || isInside(insert, insert.length - end))
    end--
  return [
    {
      from: from + start,
      to: to - end,
      insert: insert.slice(start, insert.length - end),
    },
  ]
}
