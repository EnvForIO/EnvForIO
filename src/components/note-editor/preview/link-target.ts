/** What a link node points to and which part of it is its visible text. */
import type { SyntaxNode } from '@lezer/common'
import { inRow } from '@/i18n/words'

export interface LinkTarget {
  target: string
  /** The text to show. */
  from: number
  to: number
}

/** How `Note#Part#Below` reads in a link without words of its own: "Note,
 *  Part, Below", as `with_section` in `domain/notes/context.rs` says it. */
export const spoken = (target: string): string =>
  inRow(...target.split('#').map(part => part.trim()))

/** Whether a link shows its target, for want of other words. */
export const showsTarget = ({ from }: LinkTarget, node: SyntaxNode): boolean =>
  node.name === 'WikiLink' && from === node.from + 2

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
