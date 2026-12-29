import { expect, it } from 'vitest'
import { css, readColours, type Rgb } from '@/components/map/colours'
import { colourOf, shadeOf, toneOf, type Shades } from './shade'

const years = { from: 2000, to: 2030 }
const steps: Rgb[] = [
  [0, 0, 0],
  [30, 0, 0],
  [60, 0, 0],
  [90, 0, 0],
]
const grey: Rgb = [9, 9, 9]
const colours: Shades = { steps, unknown: grey }

const inYear = (year: number | null) => colourOf(toneOf(year, years), colours)

it('gives lists and canvas the same shade of a year', () => {
  expect(inYear(2015)).toEqual([45, 0, 0])
  expect(shadeOf(2015, years)).toBe(
    'color-mix(in srgb, var(--map-3) 50%, var(--map-2))'
  )
  expect(inYear(1950)).toEqual([0, 0, 0])
  expect(inYear(2040)).toEqual([90, 0, 0])
  expect(inYear(null)).toBe(grey)
  expect(css([1.4, 2, 3], 0.5)).toBe('rgb(1 2 3 / 0.500)')
})

it('reads the theme through the canvas, however the colours are written', () => {
  // As a canvas does: any way of writing white comes back as #ffffff.
  const ctx = {
    set fillStyle(_: string) {
      return
    },
    get fillStyle() {
      return '#ffffff'
    },
  }
  document.documentElement.style.setProperty('--background', '#fff')
  const read = readColours(
    document.documentElement,
    ctx,
    read => () => read('--foreground')
  )
  expect(read.background).toEqual([255, 255, 255])
})
