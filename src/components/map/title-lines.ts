/** A title as the short lines written beside a dot. */

const WIDE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const LINE = 24 // letters in a line of a label
const LINES = 2
export const LONGEST = LINE * LINES

// Words a cut title must not end with.
const LOOSE =
  /(\s(a|an|the|of|for|in|on|to|by|with|and|via|using|from|at|over))+$/i

export const lengthOf = (text: string) =>
  [...text].reduce((sum, c) => sum + (WIDE.test(c) ? 2 : 1), 0)

export function titleLines(title: string): string[] {
  // Words, and characters where there are no spaces between words.
  const parts = title.match(WIDE.test(title) ? /[\w-]+|\S|\s/g : /\S+/g) ?? []
  const space = WIDE.test(title) ? '' : ' '
  const lines: string[] = []
  for (const part of parts) {
    const line = lines.at(-1)
    const longer = line === undefined ? part : line + space + part
    if (line !== undefined && lengthOf(longer) <= LINE)
      lines[lines.length - 1] = longer
    else if (lines.length < LINES) lines.push(part)
    else {
      lines[LINES - 1] = `${(lines[LINES - 1] ?? '').replace(LOOSE, '')}…`
      break
    }
  }
  return lines
}
