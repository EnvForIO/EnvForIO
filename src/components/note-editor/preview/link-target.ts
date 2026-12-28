/** What a link node points to and which part of it is its visible text. */
import type { SyntaxNode } from '@lezer/common'

export interface LinkTarget {
  target: string
  /** The text to show. */
  from: number
  to: number
}

/** [text](address), <address>, a bare address, or [[note|text]]; else null. */
export function linkTarget(
  node: SyntaxNode,
  read: (from: number, to: number) => string
): LinkTarget | null {
  const { from, to } = node
  if (node.name === 'WikiLink') {
    const inner = read(from + 2, to - 2)
    const bar = inner.indexOf('|')
    const shown = bar > 0 && bar < inner.length - 1 ? bar + 1 : 0
    const target = bar > 0 ? inner.slice(0, bar) : inner
    return {
      target: target.replace(/\\$/, '').trim(),
      from: from + 2 + shown,
      to: to - 2,
    }
  }
  if (node.name === 'Link') {
    const url = node.getChild('URL')
    const close = node.getChildren('LinkMark')[1]
    if (!url || !close || close.from === from + 1) return null
    const target = read(url.from, url.to).replace(/^<|>$/g, '')
    return { target, from: from + 1, to: close.from }
  }
  if (node.name === 'Autolink')
    return { target: read(from + 1, to - 1), from: from + 1, to: to - 1 }
  if (node.name === 'URL') {
    const address = read(from, to)
    const target = /^www\./i.test(address) ? `https://${address}` : address
    return { target, from, to }
  }
  return null
}
