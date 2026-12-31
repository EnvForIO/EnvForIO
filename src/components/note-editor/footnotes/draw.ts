/** What a footnote says, drawn to be read: its paragraphs and formulas. */
import { renderMath } from '../math/render'
import { inlineHtml } from '../preview/inline-dom'

export function drawWords(words: string): HTMLElement {
  const box = document.createElement('div')
  box.className = 'note-foot-words'
  for (const part of words.split(/\n[ \t]*\n/)) {
    if (part.trim() === '') continue
    const paragraph = document.createElement('p')
    const tex = /^\s*\$\$([^$]+)\$\$\s*$/.exec(part)?.[1]
    const drawn = tex === undefined ? null : renderMath(tex.trim(), true)
    if (drawn?.error === null)
      paragraph.innerHTML = drawn.html // KaTeX's own
    else paragraph.append(inlineHtml(part))
    box.append(paragraph)
  }
  return box
}
