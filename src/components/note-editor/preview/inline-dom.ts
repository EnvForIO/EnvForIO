/**
 * Draws a short piece of Markdown, such as a table cell, with the same parser
 * and classes as the text around it.
 */
import type { SyntaxNode } from '@lezer/common'
import { citeBox } from '../cite/draw'
import { noteLanguage } from '../markdown/language'
import { renderMath } from '../math/render'
import { drawMark } from '../footnotes/draw-mark'
import { linkTarget, showsTarget, spoken } from './link-target'

const ELEMENT: Record<string, string> = {
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Strikethrough: 's',
  Highlight: 'mark',
  InlineCode: 'code',
}

function draw(into: Node, node: SyntaxNode, text: string): void {
  let at = node.from
  const plain = (to: number) => {
    if (to > at) into.appendChild(document.createTextNode(text.slice(at, to)))
  }
  for (let child = node.firstChild; child; child = child.nextSibling) {
    plain(child.from)
    drawNode(into, child, text)
    at = child.to
  }
  plain(node.to)
}

function drawNode(into: Node, node: SyntaxNode, text: string): void {
  const source = text.slice(node.from, node.to)
  const element = ELEMENT[node.name]
  if (/Mark$/.test(node.name)) return
  if (/^(FootnoteRef|InlineFootnote)$/.test(node.name))
    into.appendChild(drawMark(source))
  else if (node.name === 'Escape') into.appendChild(new Text(source.slice(1)))
  else if (node.name === 'HTMLTag' && /^<br\s*\/?>$/i.test(source))
    into.appendChild(document.createElement('br'))
  else if (node.name === 'Citation') into.appendChild(citeBox(source))
  else if (node.name === 'InlineMath') {
    const mark = /^(?:\$\$|\\)/.test(source) ? 2 : 1
    const tex = source.slice(mark, -mark)
    const { html, error } = renderMath(tex, mark === 2 && source[1] !== '(')
    const span = document.createElement('span')
    if (error === null)
      span.innerHTML = html // KaTeX's own output
    else span.textContent = source
    into.appendChild(span)
  } else if (element) {
    draw(into.appendChild(document.createElement(element)), node, text)
  } else {
    const link = linkTarget(node, (from, to) => text.slice(from, to))
    if (!link) return draw(into, node, text)
    const span = document.createElement('span')
    span.className = 'note-link'
    span.dataset['target'] = link.target
    span.dataset['to'] = link.target
    const words = text.slice(link.from, link.to)
    span.textContent = showsTarget(link, node) ? spoken(words) : words
    into.appendChild(span)
  }
}

export function inlineHtml(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment()
  const tree = noteLanguage.language.parser.parse(text)
  // A cell is one paragraph; anything else ("- a") is shown as written.
  const paragraph = tree.topNode.getChild('Paragraph')
  if (paragraph) draw(fragment, paragraph, text)
  else fragment.append(text)
  return fragment
}
