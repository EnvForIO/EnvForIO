/** The beginning of a Markdown text as plain words, for a line or two. */
const ENOUGH = 160 // characters

export function firstWords(markdown: string): string {
  const start = markdown.slice(0, ENOUGH * 4) // with the marks taken off below
  // A heading says little and would run into the text, unless it is all.
  const text = start.replace(/^#{1,6}\s.*$/gm, '')
  const plain = (text.trim() === '' ? start : text)
    .replace(
      /^\s*(?:```.*|#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/gm,
      ''
    )
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // [[idea:key|its title]]
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|==|`|\$\$?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length <= ENOUGH ? plain : `${plain.slice(0, ENOUGH).trimEnd()}…`
}
