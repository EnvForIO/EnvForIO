/**
 * Mermaid behind our interface. It is only ever loaded in the frame
 * (`frame.ts`), and by the tests.
 *
 * A note cannot change how it is drawn beyond its own boxes: links and HTML
 * are off (`strict`), and our colours and fonts stay whatever its first lines
 * ask for (`secure`).
 */
import mermaid, { MermaidError } from 'mermaid'
import type { DiagramTheme, Drawing, Problem, ProblemName } from './drawing'
import { isCrowded, thinDates } from './gantt'
import { firstLine, fittedKind } from './kind'
import { downwards, measurer, sizesFor } from './mermaid-size'
import { inOurColors, variablesOf } from './mermaid-theme'

const OURS = [
  'theme',
  'themeVariables',
  'themeCSS',
  'darkMode',
  'fontFamily',
  'altFontFamily',
  'logLevel',
]

const SMALLER = 0.85 // of its size; a timeline that must be more goes down
const WIDER = [1, 1.25, 1.6, 2, 2.6] // times the room, for a crowded chart

export async function drawDiagram(
  source: string,
  theme: DiagramTheme,
  width: number
): Promise<Drawing> {
  if (source.trim() === '') return { problem: { name: 'empty', line: null } }
  try {
    return { svg: await fitted(source, theme, width) }
  } catch (error) {
    return { problem: problemOf(error, source) }
  }
}

async function render(source: string, theme: DiagramTheme, width: number) {
  const isMindMap = mermaid.detectType(source) === 'mindmap'
  const sizes =
    width > 0 ? sizesFor(source, width, measurer(theme.font)) : undefined
  mermaid.initialize({
    ...sizes,
    securityLevel: 'strict',
    secure: OURS,
    suppressErrorRendering: true,
    theme: theme.isDark ? 'dark' : 'default',
    fontFamily: theme.font,
    themeVariables: variablesOf(theme, isMindMap),
  })
  return mermaid.render('diagram', source)
}

/** The drawing for this width; wider only if its words need it. */
async function fitted(
  source: string,
  theme: DiagramTheme,
  width: number
): Promise<string> {
  const kind = fittedKind(source)
  if (kind === 'gantt') {
    const measure = measurer(theme.font)
    let svg = ''
    for (const times of WIDER) {
      svg = (await render(source, theme, width * times)).svg
      if (width === 0 || !isCrowded(svg, measure)) break
    }
    return thinDates(svg, measure)
  }
  const drawn = await render(source, theme, width)
  const down = kind === 'timeline' && width > 0 ? downwards(source) : null
  if (down && drawn.width * SMALLER > width) {
    const other = await render(down, theme, width)
    if (other.width < drawn.width) return inOurColors(other.svg, theme)
  }
  return kind === 'sankey' || kind === 'timeline'
    ? inOurColors(drawn.svg, theme)
    : drawn.svg
}

// ---------------------------------------------------------------------------
// What is wrong, in plain words

function nameOf(code: string, message: string): ProblemName {
  if (code.startsWith('UNCLOSED')) return 'unclosed'
  if (/got (?:the end of the text|a line break)/.test(message))
    return 'unfinished'
  if (code.startsWith('UNEXPECTED')) return 'unexpected'
  return code.includes('UNKNOWN') ? 'unknownName' : 'notSo'
}

export function problemOf(error: unknown, source: string): Problem {
  if (!(error instanceof MermaidError)) return { name: 'failed', line: null }
  const { code, line, diagnostics, shortMessage: details } = error
  if (code === 'LIMIT') return { name: 'tooLarge', line: null, details }
  if (code === 'UNSUPPORTED_DIAGRAM') {
    const first = firstLine(source)
    const kind = /^[a-z][\w-]*/i.exec(first.text)?.[0]
    return kind
      ? { name: 'unknownKind', line: first.line, values: { kind } }
      : { name: 'noKind', line: first.line }
  }
  const [first] = diagnostics
  // Names in Chinese are no words to most kinds of diagram without quotes.
  if ((source.codePointAt(error.offset) ?? 0) > 127)
    return {
      name: /ASCII characters only/.test(details) ? 'onlyEnglish' : 'inQuotes',
      line,
      details,
    }
  if (code !== 'SYNTAX' && code !== 'SEMANTIC')
    return { name: 'failed', line: null, details }
  return { name: nameOf(first?.code ?? '', details), line, details }
}
