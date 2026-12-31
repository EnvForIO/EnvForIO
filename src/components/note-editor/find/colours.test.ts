/** The marks at what is found have an ink of their own, so they read the same
 *  in every palette, light and dark: 4.5 to 1 at least. */
import { expect, it } from 'vitest'
import sheet from '@/theme-variables.css?raw'

const token = (name: string): string => {
  const all = [...sheet.matchAll(new RegExp(`--${name}: (#[\\da-f]{6});`, 'g'))]
  expect(all, name).toHaveLength(1) // dark does not set it anew
  return all[0]?.[1] ?? ''
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

it('can be read, and the one shown now is told from the others', () => {
  const ink = token('found-text')
  expect(contrast(ink, token('found'))).toBeGreaterThan(4.5)
  expect(contrast(ink, token('found-now'))).toBeGreaterThan(4.5)
  expect(contrast(token('found'), token('found-now'))).toBeGreaterThan(1.5)
})
