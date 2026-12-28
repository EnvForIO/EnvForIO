/**
 * The colours of the years: four steps in `theme-variables.css`, from the
 * oldest paper of a map to its newest, for the canvas and for the lists.
 */

export interface Years {
  from: number
  to: number
}

const STEPS = ['--map-1', '--map-2', '--map-3', '--map-4'] as const

/** Where a year is between the oldest and the newest of a map, 0..1. */
export function toneOf(
  year: number | null,
  years: Years | null
): number | null {
  if (year === null || !years) return null
  const { from, to } = years
  if (to === from) return 1
  return Math.min(1, Math.max(0, (year - from) / (to - from)))
}

/** Between which two steps a tone is, and how far. */
function between(tone: number) {
  const at = tone * (STEPS.length - 1)
  const step = Math.min(STEPS.length - 2, Math.floor(at))
  return { step, share: at - step }
}

export function shadeOf(year: number | null, years: Years | null): string {
  const tone = toneOf(year, years)
  if (tone === null) return 'var(--map-unknown)'
  const { step, share } = between(tone)
  return `color-mix(in srgb, var(${STEPS[step + 1]}) ${Math.round(share * 100)}%, var(${STEPS[step]}))`
}

export const YEAR_RAMP = `linear-gradient(to right, ${STEPS.map(s => `var(${s})`).join(', ')})`

export type Rgb = readonly [number, number, number]

/** What the canvas needs of the theme, read once and again when it changes. */
export interface Colours {
  steps: Rgb[]
  background: Rgb
  text: Rgb
  unknown: Rgb // without a year
  accent: Rgb
  lines: number // how strong lines and names are at least, 0..1
}

/** The theme's colours. NOTE: not to be read as written: the release build
 * shortens #ffffff to #fff. A canvas gives any colour back as #rrggbb. */
export function readColours(
  element: Element,
  ctx: Pick<CanvasRenderingContext2D, 'fillStyle'>
): Colours {
  const style = getComputedStyle(element)
  const read = (name: string): Rgb => {
    ctx.fillStyle = style.getPropertyValue(name).trim()
    const n = Number.parseInt(String(ctx.fillStyle).slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  return {
    steps: STEPS.map(read),
    background: read('--background'),
    text: read('--foreground'),
    unknown: read('--map-unknown'),
    accent: read('--map-centre'),
    lines: Number(style.getPropertyValue('--map-lines')),
  }
}

const mix = (a: Rgb, b: Rgb, share: number): Rgb => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
]

export const css = ([r, g, b]: Rgb, alpha = 1): string =>
  `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${alpha.toFixed(3)})`

/** The same colour as `shadeOf`, for the canvas. */
export function colourOf(tone: number | null, colours: Colours): Rgb {
  if (tone === null) return colours.unknown
  const { step, share } = between(tone)
  const from = colours.steps[step] ?? colours.unknown
  return mix(from, colours.steps[step + 1] ?? from, share)
}
