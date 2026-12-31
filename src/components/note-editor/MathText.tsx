/**
 * A line of plain text with its formulas set, for where a note is quoted.
 * Loaded only for a text that has one, as KaTeX is large.
 */
import 'katex/dist/katex.min.css'
import { renderMath } from './math/render'

const inner = (formula: string) =>
  formula.startsWith('$') ? formula.slice(1, -1) : formula.slice(2, -2)

export default function MathText({ text }: { text: string }) {
  return text
    .split(/(\$[^$\s](?:[^$]*[^$\s])?\$|\\\(.+?\\\))/)
    .map((part, i) => {
      const math = i % 2 === 1 ? renderMath(inner(part), false) : null
      return math && !math.error ? (
        <span key={i} dangerouslySetInnerHTML={{ __html: math.html }} />
      ) : (
        part
      )
    })
}
