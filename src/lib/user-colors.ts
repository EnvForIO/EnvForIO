/**
 * The colours a user gives projects and calendars. The database keeps a hex
 * value, some from older versions with other palettes; the screen shows one
 * of the eight `--data-*` tokens, so a new palette needs no new data.
 *
 * The files in `api/` translate on the way in (`shown`) and out (`stored`).
 */

/** Token name and the value kept for it, in the order they are offered. */
const PALETTE = {
  blue: '#346db2',
  violet: '#9378cf',
  orchid: '#a35991',
  terracotta: '#a55f44',
  sand: '#9d8548',
  leaf: '#5a8143',
  jade: '#268769',
  slate: '#65787f',
} as const

type Name = keyof typeof PALETTE

const NAMES = Object.keys(PALETTE) as Name[]
const css = (name: Name) => `var(--data-${name})`

/** What the pickers offer. */
export const USER_COLORS: { name: Name; color: string }[] = NAMES.map(name => ({
  name,
  color: css(name),
}))
export const FIRST_COLOR = css('blue')
/** The first one that is not in use yet. */
export const freeColor = (used: { color: string | null }[]): string =>
  USER_COLORS.find(({ color }) => used.every(one => one.color !== color))
    ?.color ?? FIRST_COLOR
export const PLAIN_COLOR = css('slate')

const channels = (hex: string) =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ]

/** Hue in degrees, and how far from grey, 0..1. */
function hue(hex: string): [number, number] {
  const [r, g, b] = channels(hex)
  const most = Math.max(r, g, b)
  const span = most - Math.min(r, g, b)
  if (span === 0) return [0, 0]
  const sixth =
    most === r
      ? (g - b) / span
      : most === g
        ? 2 + (b - r) / span
        : 4 + (r - g) / span
  return [(sixth * 60 + 360) % 360, span / most]
}

/** The token for a stored colour: the nearest in hue, grey if it has none. */
export function shown(stored: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(stored)) return stored // a token already
  const [degrees, strength] = hue(stored)
  if (strength < 0.33) return css('slate')
  let best: Name = 'blue'
  let least = 360
  for (const name of NAMES) {
    if (name === 'slate') continue
    const apart = Math.abs(hue(PALETTE[name])[0] - degrees)
    const distance = Math.min(apart, 360 - apart)
    if (distance < least) [best, least] = [name, distance]
  }
  return css(best)
}

/** The hex value the database keeps for a colour from the screen. */
export const stored = (color: string): string =>
  PALETTE[NAMES.find(name => css(name) === color) ?? 'slate']

/** The same rows, with their colours as tokens. */
export const withShown = <T extends { color: string | null }>(rows: T[]): T[] =>
  rows.map(row =>
    row.color === null ? row : { ...row, color: shown(row.color) }
  )
