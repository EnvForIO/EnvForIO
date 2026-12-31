/**
 * The properties at the top of a note: YAML between two lines of `---`. Two
 * such lines are also how one sets off a few words, so what is between them
 * has to read as properties: `key: value`, what belongs to a key below it,
 * comments. Else it is a text like any other, also where there is nothing
 * between them.
 *
 * This is the one rule for the page. The app has the same one
 * (`domain/notes/properties.rs`); both are tested with
 * `properties_cases.json`. What is in them is read by
 * `note-editor/properties/read.ts`.
 */

// To YAML only a space and a tab are spaces.
const KEY =
  /^(?:"(?:[^"\\]|\\[\s\S])*"[ \t]*|'(?:[^']|'')*'[ \t]*|[^ \t#:"'[\]{}|>&*!%@`,-](?:[^ \t]|[ \t]+[^ \t#])*?[ \t]*):(?:[ \t]|$)/
/** Below a key: indented, one of a list, or the end of a bracket. */
const BELOW = /^(?:[ \t]|-(?:[ \t]|$)|[\]}],?$)/

const trimmed = (line: string) => line.replace(/[ \t\r]+$/, '')
const isOpening = (line: string) =>
  trimmed(line).replace(/^\uFEFF/, '') === '---'

export interface TopRange {
  /** The YAML, without the lines of `---`. */
  start: number
  /** Where the closing line begins and ends. */
  close: number
  to: number
}

/** `lines` are those of a note, without their ends. It takes no more of them
 *  than it needs. */
export function topIn(lines: Iterable<string>): TopRange | null {
  let at = 0
  let start = 0
  let hasKey = false
  for (const whole of lines) {
    if (at === 0) {
      if (!isOpening(whole)) return null
      start = at = whole.length + 1
      continue
    }
    const line = trimmed(whole)
    if (line === '---' || line === '...')
      return hasKey ? { start, close: at, to: at + whole.length } : null
    const isBetween = line === '' || line.startsWith('#')
    if (KEY.test(line)) hasKey = true
    else if (!isBetween && !(hasKey && BELOW.test(line))) return null
    at += whole.length + 1
  }
  return null
}

export function* linesOf(text: string): Generator<string> {
  let at = 0
  for (;;) {
    const end = text.indexOf('\n', at)
    yield text.slice(at, end < 0 ? undefined : end)
    if (end < 0) return
    at = end + 1
  }
}

/** Where the properties end, behind their last line; 0 without any. */
export function propertiesEnd(text: string): number {
  const top = topIn(linesOf(text))
  return top ? Math.min(top.to + 1, text.length) : 0
}
