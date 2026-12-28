/**
 * KaTeX, with every result kept: a formula is set once however often its
 * widget is drawn again. `trust` stays off, so a note cannot bring its own
 * HTML or load anything.
 */
import katex from 'katex'

export interface Rendered {
  html: string
  /** What is wrong in a few words, or null. `html` is then empty. */
  error: string | null
}

const KEEP = 2000 // formulas; the oldest go first
const cache = new Map<string, Rendered>()

function render(tex: string, display: boolean): Rendered {
  try {
    const html = katex.renderToString(tex, {
      displayMode: display,
      strict: 'ignore', // Chinese inside \text is fine
      maxSize: 40, // em, so that a slip in \rule cannot cover the page
    })
    return { html, error: null }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const short = message
      .replace(/^KaTeX parse error: /, '')
      .replace(/ at (?:position|end of input).*$/s, '')
    return { html: '', error: short }
  }
}

export function renderMath(tex: string, display: boolean): Rendered {
  const key = (display ? '$$' : '$') + tex
  const known = cache.get(key)
  if (known) return known
  const rendered = render(tex, display)
  if (cache.size >= KEEP) {
    const [oldest] = cache.keys()
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, rendered)
  return rendered
}
