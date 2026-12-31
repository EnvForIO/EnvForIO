import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isReadable, seenThrough } from './check'

it.each([
  'opacity(0)',
  'opacity(0.5) opacity(0.2)',
  'brightness(0)',
  'blur(60px)',
  'blur(2px) blur(2px)',
  'contrast(0)',
  'invert(0.5)',
])('finds nothing to see behind %s', filter => {
  expect(seenThrough(filter)).toBeLessThan(0.15)
})

it.each([
  'none',
  '',
  'sepia(0.3)',
  'brightness(0.8)',
  'invert(1)',
  'blur(0.5px)',
  'drop-shadow(rgb(0, 0, 0) 0px 0px 4px)',
])('leaves %s alone', filter => expect(seenThrough(filter)).toBe(1))

describe('words on what lies behind them', () => {
  // jsdom has no canvas: this one knows rgb() and hands the pixel back.
  beforeEach(() => {
    const pen = {
      fillStyle: '',
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      getImageData: () => {
        const [r = 0, g = 0, b = 0, a = 1] = (
          pen.fillStyle.match(/[\d.]+/g) ?? [0, 0, 0, 0]
        ).map(Number)
        return { data: new Uint8ClampedArray([r, g, b, a * 255]) }
      },
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      pen as unknown as CanvasRenderingContext2D & GPUCanvasContext
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })
  const LIGHT = 'rgb(238, 238, 238)'
  const words = (behind: string, color = LIGHT) => {
    document.body.innerHTML = `<div style="background-color: ${LIGHT}"><div style='${behind}'><p style="font-size: 14px; color: ${color}">Settings</p></div></div>`
    return isReadable(document.querySelector('p') as Element)
  }

  it.each([
    'background-color: rgb(17, 34, 51)',
    'background-image: linear-gradient(rgb(17, 34, 51), rgb(68, 85, 102))',
    'background-image: linear-gradient(rgb(238, 238, 238), rgb(17, 34, 51))',
    'background-image: url("data:image/png;base64,AAAA")',
  ])('light ones can be read on %s', behind => expect(words(behind)).toBe(true))
  it.each([
    '',
    'background-image: linear-gradient(rgb(230, 230, 230), rgb(250, 250, 250))',
    'background-image: linear-gradient(rgba(0, 0, 0, 0.1), rgba(0, 0, 0, 0))',
  ])('light ones are lost on a light ground: %s', behind =>
    expect(words(behind)).toBe(false)
  )
  it('transparent ones are lost everywhere', () =>
    expect(words('', 'rgba(0, 0, 0, 0)')).toBe(false))
})
