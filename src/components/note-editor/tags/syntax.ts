/**
 * `#tags` as Obsidian has them, and the parser's part of it: letters of any
 * language, digits, `_`, `-`, `/`, emoji and symbols such as `°`, not digits alone, at the start of
 * a line or behind a space. The rules are those of `domain/notes/tags.rs`;
 * both are tested with `tag_cases.json`.
 */
import type { InlineContext, MarkdownConfig } from '@lezer/markdown'

const HASH = 35
const SIGN = String.raw`(?:[\p{L}\p{M}\p{N}_\-\p{Extended_Pictographic}]|\u200d|\ufe0f|(?![\0-\x7f])\p{S})`
const NAME = `${SIGN}+(?:/${SIGN}+)*`
const NAME_AT = new RegExp(NAME, 'uy')
const WHOLE = new RegExp(`^${NAME}$`, 'u')
const MARKS = String.raw`(?:\*{1,3}|_{1,3}|~~|==)?`
/** What may stand before a tag: nothing, a space, and marks around it. */
const BEFORE = new RegExp(String.raw`(?:(?:^|\n)[ \t>]*|\s)${MARKS}$`)
const LONGEST = 200 // characters looked at before a tag

/** What has been typed of a tag, up to the cursor. */
export const TYPED = new RegExp(
  String.raw`(?:^[ \t>]*|\s)${MARKS}#((?:${SIGN}|/)*)$`,
  'u'
)
export const REST = new RegExp(String.raw`^(?:${SIGN}|/)+`, 'u')

/** The name of a tag without its `#`, or null when it cannot be one. */
export function tagName(text: string): string | null {
  const name = text.trim().replace(/^#/, '').replace(/\/+$/, '')
  const isName = /[^0-9]/.test(name) && /[^_\-/]/.test(name)
  return isName && WHOLE.test(name) ? name : null
}

/** The same for all ways to write it. */
export const tagKey = (name: string): string =>
  name.toLowerCase().normalize('NFC')

function nameAt(text: string, at: number): string | null {
  NAME_AT.lastIndex = at
  const found = NAME_AT.exec(text)?.[0]
  return found === undefined ? null : tagName(found)
}

function parseTag(cx: InlineContext, next: number, pos: number): number {
  if (next !== HASH) return -1
  const from = Math.max(cx.offset, pos - LONGEST)
  const before = cx.slice(from, pos)
  // Cut off in the middle, its start is none of a line.
  if (!BEFORE.test(from > cx.offset ? `x${before}` : before)) return -1
  const rest = cx.slice(pos + 1, cx.end)
  // In a {{field}} of a template.
  if (/\{\{[^{}\n]*$/.test(before) && /^[^{}\n]*\}\}/.test(rest)) return -1
  const name = nameAt(rest, 0)
  if (name === null) return -1
  return cx.addElement(cx.elt('Tag', pos, pos + 1 + name.length))
}

export const tagSyntax: MarkdownConfig = {
  defineNodes: [{ name: 'Tag' }],
  parseInline: [{ name: 'Tag', parse: parseTag, before: 'Emphasis' }],
}
