/** Mixing colours and reading on them, for `mermaid-theme.ts`. Hex only, as
 *  the tokens of theme-variables.css are. */
type Rgb = [number, number, number]

const parse = (hex: string): Rgb => {
  const digits = hex.replace('#', '')
  const at = (i: number) => parseInt(digits.slice(i, i + 2), 16) || 0
  return [at(0), at(2), at(4)]
}

/** `share` of `b` in `a`, 0..1. */
export function mix(a: string, b: string, share: number): string {
  const [x, y] = [parse(a), parse(b)]
  const part = (i: 0 | 1 | 2) =>
    Math.round(x[i] + (y[i] - x[i]) * share)
      .toString(16)
      .padStart(2, '0')
  return `#${part(0)}${part(1)}${part(2)}`
}

/** As CSS's `brightness(120%)`. */
export const brighter = (hex: string) =>
  `#${parse(hex)
    .map(part => Math.min(255, Math.round(part * 1.2)))
    .map(part => part.toString(16).padStart(2, '0'))
    .join('')}`

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map(part => {
    const c = part / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** As WCAG counts it: 4.5 and more for text. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** As much of `color` on `ground` as leaves `ink` readable on it. */
export function fillUnder(
  ink: string,
  color: string,
  ground: string,
  share: number
): string {
  for (let left = share; left > 0.05; left -= 0.05) {
    const fill = mix(ground, color, left)
    if (contrast(ink, fill) >= 5) return fill
  }
  return ground
}
