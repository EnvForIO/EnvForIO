/**
 * Whether a note's text begins with its name as a heading, as notes from
 * Obsidian and VS Code do. Then the heading is the title on the page, and the
 * name is not shown a second time above it.
 */

/** Without what a file name cannot have, or has only by accident. */
const plain = (text: string) =>
  text
    .replace(/[\\/:*?"<>|#^[\]`$_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const FRONT_MATTER = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/
const HEADING = /^\s*(?:#{1,6}[ \t]+(.+)|(\S.*)\r?\n(?:=+|-+)[ \t]*(?:\r?\n|$))/

export function saysItsName(text: string, name: string): boolean {
  const [, hashed, underlined] =
    HEADING.exec(text.replace(FRONT_MATTER, '')) ?? []
  const heading = plain(hashed?.replace(/\s#+\s*$/, '') ?? underlined ?? '')
  return heading !== '' && heading === plain(name)
}
