/**
 * How monitor readings read: sizes in 1024 steps labelled KB/MB/GB as
 * Windows' Task Manager does, rates per second, whole percentages, and the
 * colours that say how a value is doing.
 */

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

export function bytes(n: number): string {
  let value = n
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  return `${value.toFixed(digits)} ${UNITS[unit]}`
}

export const rate = (n: number) => `${bytes(n)}/s`

export const percent = (n: number) => `${Math.round(n)}%`

export const ghz = (mhz: number) => `${(mhz / 1000).toFixed(2)} GHz`

/** How long a program has run, two units at most: 45s, 12m, 3h 05m, 2d 4h. */
export function duration(secs: number): string {
  const m = Math.floor(secs / 60)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (d > 0) return `${d}d ${h % 24}h`
  if (h > 0) return `${h}h ${String(m % 60).padStart(2, '0')}m`
  if (m > 0) return `${m}m`
  return `${secs}s`
}

/** used of total as a percentage; 0 when the total is unknown. */
export const share = (used: number, total: number) =>
  total > 0 ? (used / total) * 100 : 0

/**
 * Colour follows the value, as Grafana's thresholds do: green while low,
 * yellow from the warning threshold, red from the critical one. As text the
 * colours are darker than as a fill, or they could not be read.
 */
export type Level = 'ok' | 'warn' | 'bad'
export const LEVEL_COLOR: Record<Level, string> = {
  ok: 'var(--level-ok)',
  warn: 'var(--level-warn)',
  bad: 'var(--level-bad)',
}

/** A percentage: under 70 fine, under 90 warn, else bad. */
export const level = (pct: number): Level =>
  pct < 70 ? 'ok' : pct < 90 ? 'warn' : 'bad'

/** A GPU temperature in °C: under 70 fine, under 85 warn, else bad. */
export const tempLevel = (celsius: number): Level =>
  celsius < 70 ? 'ok' : celsius < 85 ? 'warn' : 'bad'

/** A figure is plain, however high: red is for what is wrong. */
export const figureColor = (isWrong: boolean) =>
  isWrong ? LEVEL_COLOR.bad : 'var(--foreground)'
export const tempColor = (celsius: number) =>
  figureColor(tempLevel(celsius) === 'bad')

/** The load of a GPU or of the CPU, as a bar or a curve. */
export const loadFill = (pct: number) => `var(--level-${level(pct)}-fill)`
/** How full a store is: red only once that is a trouble (`machine.ts`). */
export const storeFill = (pct: number, isFull: boolean) =>
  `var(--level-${isFull ? 'bad' : pct < 70 ? 'ok' : 'warn'}-fill)`

/** The heatmap scale (DCGM style): pale at 0, green, yellow, red at 100. */
const HEAT: [number, string][] = [
  [0, 'var(--level-idle)'],
  [50, 'var(--level-ok-fill)'],
  [75, 'var(--level-warn-fill)'],
  [100, 'var(--level-bad-fill)'],
]

export function heat(pct: number): string {
  const p = Math.min(100, Math.max(0, pct))
  const at = HEAT.findIndex(([to]) => p <= to)
  const [to, color] = HEAT[at] ?? [0, 'var(--level-idle)']
  const before = HEAT[at - 1]
  if (!before) return color
  const share = Math.round(((p - before[0]) / (to - before[0])) * 100)
  return `color-mix(in oklab, ${color} ${share}%, ${before[1]})`
}
