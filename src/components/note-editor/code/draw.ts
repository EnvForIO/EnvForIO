/**
 * Draws a picture of code on a canvas, sign for sign: an SVG with HTML in it
 * would lose the fonts, and a canvas it was drawn on could not be saved.
 */
import type { TagStyle } from '@codemirror/language'
import { FONT, type Measure, type Plan, ROW } from './layout'
import type { Look } from './look'

const TITLE = 13 // px
const RADIUS = 12
/** Dots per px: a short piece is enlarged on a slide, a long one is not. */
const sharpness = (plan: Plan) => (plan.rows.length > 120 ? 2 : 3)

const codeFont = (look: Look, style: TagStyle | null) =>
  `${style?.fontStyle ?? 'normal'} ${style?.fontWeight ?? 400} ${FONT}px ${look.mono}`
const titleFont = (look: Look) => `600 ${TITLE}px ${look.sans}`

function penOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('No canvas')
  // As wide at every size, or what is measured would not be what is drawn.
  pen.textRendering = 'geometricPrecision'
  return pen
}

/** Signs of code each on its own, or a font makes one of two: != into ≠. A
 *  canvas cannot be told not to. Other scripts stay whole; they need it. */
const apart = (text: string) =>
  text.match(/[\x20-\x7e]\p{M}*|[^\x20-\x7e]+/gu) ?? []

export function measureIn(look: Look): Measure {
  const pen = penOf(document.createElement('canvas'))
  const known = new Map<string, number>()
  const width = (font: string, text: string) => {
    const key = `${font}\n${text}`
    let width = known.get(key)
    if (width === undefined) {
      pen.font = font
      width = pen.measureText(text).width
      known.set(key, width)
    }
    return width
  }
  return (text, style) => {
    if (style === 'title') return width(titleFont(look), text)
    const font = codeFont(look, style)
    return apart(text).reduce((sum, sign) => sum + width(font, sign), 0)
  }
}

export function draw(
  canvas: HTMLCanvasElement,
  plan: Plan,
  look: Look,
  measure: Measure
): void {
  const scale = sharpness(plan)
  canvas.width = plan.width * scale
  canvas.height = plan.height * scale
  const pen = penOf(canvas)
  pen.scale(scale, scale)
  pen.fillStyle = plan.isTinted ? look.frame : look.paper
  pen.fillRect(0, 0, plan.width, plan.height)
  if (plan.isTinted) {
    const { margin } = plan
    pen.fillStyle = look.paper
    pen.beginPath()
    pen.roundRect(
      margin,
      margin,
      plan.width - 2 * margin,
      plan.height - 2 * margin,
      RADIUS
    )
    pen.fill()
  }

  // One line for all signs of a row, whichever font they come from.
  const write = (text: string, x: number, top: number, size: number) =>
    pen.fillText(text, x, top + ROW / 2 + size * 0.35)

  if (plan.title !== '') {
    pen.font = titleFont(look)
    pen.fillStyle = look.faint
    write(plan.title, plan.edge, plan.edge, TITLE)
  }
  plan.rows.forEach(({ number, parts }, i) => {
    const top = plan.top + i * ROW
    if (number !== null && plan.numbersEnd !== null) {
      pen.font = codeFont(look, null)
      pen.fillStyle = look.faint
      pen.textAlign = 'right'
      write(String(number), plan.numbersEnd, top, FONT)
      pen.textAlign = 'left'
    }
    for (const { x, text, style } of parts) {
      pen.font = codeFont(look, style)
      pen.fillStyle = look.colors.get(String(style?.color)) ?? look.ink
      let at = plan.left + x
      for (const sign of apart(text)) {
        write(sign, at, top, FONT)
        at += measure(sign, style)
      }
    }
  })
}

export const pngOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('No picture'))),
      'image/png'
    )
  )
