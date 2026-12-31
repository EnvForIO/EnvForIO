/**
 * Charts for the width they have (`kind.ts`), with words as large as in the
 * other kinds. What a note says itself in its first lines goes before this.
 */
import type { MermaidConfig } from 'mermaid'
import { firstLine, fittedKind } from './kind'

export const TEXT = 13 // px, of a chart's words

const SIDE = 36 // px beside a gantt chart, half a date

export type Measure = (text: string) => number // px, at the size of TEXT

export function measurer(font: string): Measure {
  const pen =
    typeof OffscreenCanvas === 'undefined'
      ? null
      : new OffscreenCanvas(1, 1).getContext('2d')
  if (!pen) return text => text.length * TEXT * 0.6
  pen.font = `${TEXT}px ${font}`
  return text => pen.measureText(text).width
}

const between = (least: number, value: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, value)))

/** The names of a chart's sections, which stand at its start. */
const sectionsOf = (source: string) =>
  [...source.matchAll(/^[ \t]*section[ \t]+(.+)$/gm)].map(([, name = '']) =>
    name.trim()
  )

export function sizesFor(
  source: string,
  width: number,
  measure: Measure
): MermaidConfig {
  switch (fittedKind(source)) {
    case 'gantt': {
      const names = sectionsOf(source).map(measure)
      const start = names.length > 0 ? Math.max(...names) + 24 : SIDE
      return {
        gantt: {
          useWidth: width,
          leftPadding: between(SIDE, start, width * 0.4),
          rightPadding: SIDE,
          fontSize: TEXT,
          sectionFontSize: TEXT,
          barHeight: 24,
          barGap: 6,
        },
      }
    }
    case 'timeline':
      return { timeline: { leftMargin: 0, padding: 8 } }
    case 'xychart':
      return {
        xyChart: {
          width: Math.min(700, width),
          height: between(260, width * 0.7, 420),
          titleFontSize: 17,
        },
      }
    case 'quadrant': {
      const side = Math.min(500, width)
      return {
        quadrantChart: {
          chartWidth: side,
          chartHeight: side,
          titleFontSize: 17,
          quadrantLabelFontSize: 14,
          xAxisLabelFontSize: 14,
          yAxisLabelFontSize: 14,
        },
      }
    }
    case 'sankey':
      return {
        sankey: {
          width: Math.min(700, width),
          height: between(240, width * 0.65, 400),
        },
      }
    case 'pie':
      return width < 560 ? { pie: { legendPosition: 'bottom' } } : {}
    case 'journey': {
      const steps = source.match(/^[^:\n]+:\s*\d+/gm)?.length ?? 1
      const box = (width - 150) / steps - 12
      return {
        journey: {
          titleFontSize: '18px',
          leftMargin: 100,
          width: between(80, box, 150),
          taskMargin: 12,
        },
      }
    }
    case 'radar': {
      const side = between(200, width - 140, 420)
      return {
        radar: { width: side, height: side, marginLeft: 70, marginRight: 70 },
      }
    }
    case 'treemap':
      return { treemap: { nodeWidth: Math.floor(width / 10) } }
    case 'packet':
      return { packet: { bitWidth: between(10, (width - 10) / 32, 32) } }
    default:
      return {}
  }
}

/** A timeline from left to right takes 200 px a period and more. One that
 *  does not say which way it goes may go down instead. */
export function downwards(source: string): string | null {
  const { text, line } = firstLine(source)
  if (text !== 'timeline') return null
  const lines = source.split('\n')
  lines[line - 1] = 'timeline TD'
  return lines.join('\n')
}
