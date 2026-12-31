/**
 * Which kinds of diagram are drawn for the width they have. Boxes and arrows
 * are as large as their words; a chart is as large as it is told, and
 * Mermaid's own sizes are those of a web page.
 */
const FITTED = {
  gantt: /^gantt\b/,
  timeline: /^timeline\b/,
  xychart: /^xychart(?:-beta)?\b/,
  quadrant: /^quadrantChart\b/,
  sankey: /^sankey(?:-beta)?\b/,
  pie: /^pie\b/,
  journey: /^journey\b/,
  radar: /^radar(?:-beta)?\b/,
  treemap: /^treemap(?:-beta)?\b/,
  packet: /^packet(?:-beta)?\b/,
}
export type Fitted = keyof typeof FITTED

/** The first line that says something, behind front matter and comments. */
export function firstLine(source: string): { text: string; line: number } {
  const lines = source.split('\n')
  let i = 0
  if (lines[0]?.trim() === '---')
    i = lines.findIndex((line, n) => n > 0 && line.trim() === '---') + 1
  while (i < lines.length && /^\s*(?:%%.*)?$/.test(lines[i] ?? '')) i++
  return { text: lines[i]?.trim() ?? '', line: i + 1 }
}

export function fittedKind(source: string): Fitted | null {
  const { text } = firstLine(source)
  const kinds = Object.keys(FITTED) as Fitted[]
  return kinds.find(kind => FITTED[kind].test(text)) ?? null
}

const STEP = 20 // px, so that a few more or less change nothing
const LEAST = 280 // px; in less it is scrolled
const MOST = 1400 // px

/** The width to draw it for; 0 for a kind that has its own. */
export function widthFor(source: string, room: number): number {
  if (room <= 0 || !fittedKind(source)) return 0
  const width = Math.min(MOST, Math.max(LEAST, room))
  return Math.floor(width / STEP) * STEP
}
