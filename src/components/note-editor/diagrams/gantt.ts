/**
 * A gantt chart as Mermaid draws it for a width: whether its words have the
 * room, and its dates, which it writes ten of whatever the room is, thinned
 * out and as large as the other words nearly are.
 */
import { type Measure, TEXT } from './mermaid-size'

const DATE = 12 // px; TEXT would not leave room below the axis
const APART = 10 // px between two dates

const read = (svg: string) =>
  new DOMParser()
    .parseFromString(svg, 'text/html')
    .querySelector<SVGSVGElement>('body > svg')

const numberOf = (element: Element | null | undefined, name: string) =>
  parseFloat(element?.getAttribute(name) ?? '') || 0

/** Whether a task's name runs into a section's, or out of the picture. */
export function isCrowded(svg: string, measure: Measure): boolean {
  const root = read(svg)
  if (!root) return false
  const width = root.viewBox?.baseVal?.width ?? 0
  const end = width || Number(root.getAttribute('viewBox')?.split(' ')[2])
  const names = [...root.querySelectorAll('.sectionTitle')]
  const start = Math.max(
    0,
    ...names.map(e => numberOf(e, 'x') + measure(e.textContent))
  )
  return [...root.querySelectorAll('[class*="taskText"]')].some(text => {
    const x = numberOf(text, 'x')
    const long = measure(text.textContent)
    const anchor = text.getAttribute('text-anchor')
    const from =
      anchor === 'end' ? x - long : anchor === 'middle' ? x - long / 2 : x
    return from < start || from + long > end + 1
  })
}

/** The line of today begins in the title and ends below the dates. */
function keepToGrid(root: Element): void {
  const grid = root.querySelector('.tick line')
  const today = root.querySelector('line.today')
  if (!grid || !today) return
  today.setAttribute('y1', grid.getAttribute('y2') ?? '')
  today.setAttribute('y2', grid.getAttribute('y1') ?? '')
}

export function thinDates(svg: string, measure: Measure): string {
  const root = read(svg)
  if (!root) return svg
  keepToGrid(root)
  for (const axis of root.querySelectorAll('.grid')) {
    const ticks = [...axis.querySelectorAll('.tick')]
    const room = (text: string) => (measure(text) * DATE) / TEXT + APART
    // Every one, every second, … until none touches the next.
    const fits = (every: number) => {
      let last = -Infinity
      return ticks
        .filter((_, i) => i % every === 0)
        .every(tick => {
          const text = tick.querySelector('text')
          const half = room(text?.textContent ?? '') / 2
          const x = numberOf(text, 'x')
          const isFree = x - half >= last
          last = x + half
          return isFree
        })
    }
    let every = 1
    while (every < ticks.length && !fits(every)) every++
    ticks.forEach((tick, i) => {
      if (i % every !== 0) tick.remove()
      else tick.querySelector('text')?.setAttribute('font-size', String(DATE))
    })
  }
  return root.outerHTML
}
