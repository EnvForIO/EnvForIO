/**
 * The colours of the years: four steps in `theme-variables.css`, from the
 * oldest paper of a map to its newest, for the canvas and for the lists.
 */
import type { ReadColours, Rgb } from '@/components/map/colours'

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

/** The colours of the steps, for the canvas. */
export interface Shades {
  steps: Rgb[]
  unknown: Rgb // without a year
}

const mix = (a: Rgb, b: Rgb, share: number): Rgb => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
]

/** The same colour as `shadeOf`, for the canvas. */
export function colourOf(tone: number | null, colours: Shades): Rgb {
  if (tone === null) return colours.unknown
  const { step, share } = between(tone)
  const from = colours.steps[step] ?? colours.unknown
  return mix(from, colours.steps[step + 1] ?? from, share)
}

/** The colours of papers on a map. */
export const paperColours: ReadColours = read => {
  const shades = { steps: STEPS.map(read), unknown: read('--map-unknown') }
  return ({ tone }) => colourOf(tone, shades)
}
