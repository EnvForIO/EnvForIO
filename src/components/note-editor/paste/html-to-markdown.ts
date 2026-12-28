/**
 * A copied piece of a web page as clean Markdown. Formulas come over as TeX
 * where the page carries it (KaTeX, MathJax, arXiv, Wikipedia). Returns null
 * when the page adds nothing to the plain text, as with code from an editor,
 * which is only coloured spans.
 */
import TurndownService from 'turndown'

const STRUCTURE =
  'a[href], h1, h2, h3, h4, h5, h6, ul, ol, table, strong, b, em, i, code, blockquote, img, math'

const service = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  hr: '---',
})
service.remove(['style', 'script', 'title', 'meta', 'noscript', 'button'])

const escape = service.escape.bind(service)
service.escape = text => escape(text).replaceAll('$', '\\$')

service.addRule('formula', {
  filter: node => node.hasAttribute('data-tex'),
  replacement: (_, node) => {
    const tex = (node as HTMLElement).dataset['tex'] ?? ''
    const block = (node as HTMLElement).dataset['display'] === 'true'
    return block ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`
  },
})
service.addRule('deleted', {
  filter: ['del', 's'],
  replacement: content => `~~${content}~~`,
})
// Only pictures that stay reachable; a page's inline data would flood a note.
service.addRule('picture', {
  filter: 'img',
  replacement: (_, node) => {
    const image = node as HTMLImageElement
    const source = image.getAttribute('src') ?? ''
    const alt = image.alt.replace(/[[\]\n]/g, ' ').trim()
    return /^https:/.test(source) ? `![${alt}](${source})` : alt
  },
})
// "- text" instead of Turndown's "-   text".
service.addRule('item', {
  filter: 'li',
  replacement: (content, node) => {
    const list = node.parentElement
    const index = list ? [...list.children].indexOf(node as Element) : 0
    const sign = list?.nodeName === 'OL' ? `${index + 1}. ` : '- '
    const text = content.trim().replace(/\n+/g, '\n')
    return `${sign}${text.replaceAll('\n', `\n${' '.repeat(sign.length)}`)}\n`
  },
})

// ---------------------------------------------------------------------------
// Tables

service.addRule('cell', {
  filter: ['th', 'td'],
  replacement: content =>
    ` ${content
      .trim()
      .replace(/\s*\n\s*/g, ' ')
      .replace(/(?<!\\)\|/g, '\\|')} |`,
})
service.addRule('row', {
  filter: 'tr',
  replacement: (content, node) => {
    const row = node as HTMLTableRowElement
    const first = row.closest('table')?.querySelector('tr') === row
    const line = first ? `\n|${' --- |'.repeat(row.cells.length)}` : ''
    return `\n|${content}${line}`
  },
})
service.addRule('section', {
  filter: ['thead', 'tbody', 'tfoot'],
  replacement: content => content,
})
service.addRule('table', {
  filter: 'table',
  replacement: content => `\n\n${content.trim()}\n\n`,
})

// ---------------------------------------------------------------------------

/** Replaces every formula by one element that only holds its TeX. */
function gatherFormulas(page: Document): void {
  const boxes = '.katex-display, .katex, mjx-container, .mwe-math-element, math'
  for (const box of page.querySelectorAll(boxes)) {
    if (!box.isConnected) continue // was inside one already replaced
    const math = box.matches('math') ? box : box.querySelector('math')
    const annotation = box.querySelector(
      'annotation[encoding="application/x-tex"]'
    )
    const tex = annotation?.textContent ?? math?.getAttribute('alttext')
    if (!tex) continue
    const holder = page.createElement('span')
    const plain = /^\{\\displaystyle\s(.*)\}$/s.exec(tex.trim())?.[1] ?? tex
    holder.dataset['tex'] = plain.trim()
    const display =
      box.matches('.katex-display, [display="true"]') ||
      math?.getAttribute('display') === 'block'
    holder.dataset['display'] = String(display)
    holder.textContent = plain // Turndown drops empty elements
    box.replaceWith(holder)
  }
}

export function htmlToMarkdown(html: string): string | null {
  const page = new DOMParser().parseFromString(html, 'text/html')
  gatherFormulas(page)
  // Google Docs wraps everything in one <b> that is not bold.
  for (const b of page.querySelectorAll('b[style*="font-weight:normal"]'))
    b.replaceWith(...b.childNodes)
  if (!page.querySelector(`${STRUCTURE}, [data-tex]`)) return null
  return service.turndown(page.body).trim()
}
