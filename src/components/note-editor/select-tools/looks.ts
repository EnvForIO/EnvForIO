/**
 * How a piece of Markdown looks, letter by letter: what is bold, italic or
 * marked, and which signs only say so. With this a change of the text can be
 * tried first and compared with what was wanted.
 */
import type { SyntaxNodeRef } from '@lezer/common'
import { noteLanguage } from '../markdown/language'

export type Kind = 'bold' | 'italic' | 'mark'

export const KINDS: Record<Kind, { node: string; sign: string }> = {
  bold: { node: 'StrongEmphasis', sign: '**' },
  italic: { node: 'Emphasis', sign: '*' },
  mark: { node: 'Highlight', sign: '==' },
}

/** `**bold**` with its signs; from and to are around them. */
export interface Span {
  kind: Kind | 'other'
  from: number
  to: number
  /** The text between the signs. */
  start: number
  end: number
}

export interface Looks {
  spans: Span[]
  /** Pieces that are only good as a whole: formulas, code, links. */
  wholes: { from: number; to: number; name: string }[]
  /** For every letter that is shown: where it is and how it looks. */
  letters: { at: number; letter: string; look: string }[]
}

const WHOLE =
  /^(?:InlineMath|InlineCode|WikiLink|Autolink|URL|Image|HTMLTag|Entity|Escape|Citation|Footnote\w*)$/
const STYLED = /^(?:StrongEmphasis|Emphasis|Highlight|Strikethrough)$/

export function looksOf(text: string): Looks {
  const spans: Span[] = []
  const wholes: Looks['wholes'] = []
  const looks = Array.from({ length: text.length }, () => '')
  const hidden = new Set<number>()
  const hide = ({ from, to }: { from: number; to: number }) => {
    for (let i = from; i < to; i++) hidden.add(i)
  }
  const enter = (ref: SyntaxNodeRef) => {
    const { name, from, to, node } = ref
    if (STYLED.test(name)) {
      const first = node.firstChild
      const last = node.lastChild
      if (!first || !last) return true
      hide(first)
      hide(last)
      const kind = (Object.keys(KINDS) as Kind[]).find(
        k => KINDS[k].node === name
      )
      spans.push({
        kind: kind ?? 'other',
        from,
        to,
        start: first.to,
        end: last.from,
      })
      for (let i = first.to; i < last.from; i++) looks[i] += name.charAt(0)
      return true
    }
    if (name === 'Link' && node.getChild('URL')) {
      // Its text can be bold; its address cannot.
      const [open, close] = node.getChildren('LinkMark')
      wholes.push({ from, to, name })
      if (open) hide(open)
      if (close) hide({ from: close.from, to })
      return true
    }
    if (!WHOLE.test(name)) return true
    wholes.push({ from, to, name })
    return false
  }
  noteLanguage.language.parser.parse(text).iterate({ enter })
  const letters: Looks['letters'] = []
  for (let i = 0; i < text.length; i++) {
    const letter = text.charAt(i)
    // Of a space nobody sees whether it is bold.
    const look = /\s/.test(letter) ? '' : [...(looks[i] ?? '')].sort().join('')
    if (!hidden.has(i)) letters.push({ at: i, letter, look })
  }
  return { spans, wholes, letters }
}
