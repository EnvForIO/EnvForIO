/**
 * A line of plain text with its formulas set, for where a note is quoted.
 * Loaded only for a text that has one, as KaTeX is large.
 */
import 'katex/dist/katex.min.css'
import { renderMath } from './math/render'

export default function MathText({ text }: { text: string }) {
  return text.split(/(\$[^$\s](?:[^$]*[^$\s])?\$)/).map((part, i) => {
    const math = i % 2 === 1 ? renderMath(part.slice(1, -1), false) : null
    return math && !math.error ? (
      <span key={i} dangerouslySetInnerHTML={{ __html: math.html }} />
    ) : (
      part
    )
  })
}
