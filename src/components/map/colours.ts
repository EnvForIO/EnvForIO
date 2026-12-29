/** The colours of a map, read from the theme for the canvas. */
import type { Body } from './scene'

export type Rgb = readonly [number, number, number]

/** What the canvas needs of the theme, read once and again when it changes. */
export interface Colours {
  background: Rgb
  text: Rgb
  accent: Rgb
  lines: number // how strong lines and names are at least, 0..1
  of: (dot: Pick<Body, 'kind' | 'tone'>) => Rgb
}

export type ReadColours = (read: (name: string) => Rgb) => Colours['of']

/** The theme's colours. NOTE: not to be read as written: the release build
 * shortens #ffffff to #fff. A canvas gives any colour back as #rrggbb. */
export function readColours(
  element: Element,
  ctx: Pick<CanvasRenderingContext2D, 'fillStyle'>,
  ofDots: ReadColours
): Colours {
  const style = getComputedStyle(element)
  const read = (name: string): Rgb => {
    ctx.fillStyle = style.getPropertyValue(name).trim()
    const n = Number.parseInt(String(ctx.fillStyle).slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  return {
    background: read('--background'),
    text: read('--foreground'),
    accent: read('--map-centre'),
    lines: Number(style.getPropertyValue('--map-lines')),
    of: ofDots(read),
  }
}

// Thousands of lines in a frame have one of a few colours.
const written = new WeakMap<Rgb, Map<number, string>>()

export function css(colour: Rgb, alpha = 1): string {
  const key = Math.round(alpha * 1000)
  let known = written.get(colour)
  if (!known) written.set(colour, (known = new Map()))
  let text = known.get(key)
  if (text === undefined) {
    const [r, g, b] = colour.map(Math.round)
    text = `rgb(${r} ${g} ${b} / ${(key / 1000).toFixed(3)})`
    known.set(key, text)
  }
  return text
}
