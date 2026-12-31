/**
 * A diagram as a picture for paper: on white and in our light colours,
 * whatever the window looks like, and with enough dots for a printer. For the
 * export as LaTeX (`api/note-export.ts`).
 */
import type { DiagramTheme } from './drawing'
import { draw } from './engine'
import { firstLine, fittedKind, widthFor } from './kind'
import { type Picture, safePicture } from './safe-svg'
import { addressOf } from './show'
import { themeNow } from './theme'

const ROOM = 560 // px, what a chart is drawn for: 13 px are 8 pt in an article
const SHARP = 4 // dots per px, 384 an inch
const MOST_DOTS = 40_000_000 // more, and it is less sharp
const LONGEST = 16_000 // dots a side, what a canvas can have

/** Petrol, light, as in theme-variables.css (`print.test.ts` compares). */
export const PAPER: Omit<DiagramTheme, 'font'> = {
  isDark: false,
  background: '#ffffff',
  text: '#1e2729',
  line: '#546265',
  box: '#dde9eb',
  boxText: '#004650',
  group: '#f1f4f5',
  border: '#cad3d5',
  late: '#ab1621',
  data: [
    '#346db2',
    '#a55f44',
    '#268769',
    '#9d8548',
    '#9378cf',
    '#5a8143',
    '#a35991',
    '#65787f',
  ],
}

/** A line for today would be wrong on paper tomorrow. One the note itself asks
 *  for stays. */
export function withoutToday(source: string): string {
  if (fittedKind(source) !== 'gantt' || /^\s*todayMarker\b/m.test(source))
    return source
  const lines = source.split('\n')
  lines.splice(firstLine(source).line, 0, 'todayMarker off')
  return lines.join('\n')
}

/** How many dots a px gets in a picture of this size. */
export const sharpness = (width: number, height: number): number =>
  Math.min(
    SHARP,
    Math.sqrt(MOST_DOTS / (width * height)),
    LONGEST / Math.max(width, height)
  )

async function pngOf(picture: Picture): Promise<Blob | null> {
  const { width, height } = picture
  const image = new Image(width, height)
  image.src = addressOf(picture)
  await image.decode()
  const scale = sharpness(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const pen = canvas.getContext('2d')
  if (!pen) return null
  pen.fillStyle = PAPER.background
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const read = () => (typeof reader.result === 'string' ? reader.result : '')
    reader.onload = () => resolve(read().replace(/^[^,]*,/, ''))
    reader.onerror = () => reject(reader.error ?? new Error('Not read'))
    reader.readAsDataURL(blob)
  })
}

export interface Print {
  width: number // px, as on the screen
  height: number
  png: string // base64
}

/** Null for a diagram that cannot be drawn. */
export async function printOf(source: string): Promise<Print | null> {
  const theme = { ...PAPER, font: themeNow().font }
  const width = widthFor(source, ROOM)
  const drawing = await draw(withoutToday(source), theme, width, true)
  const picture = 'svg' in drawing ? safePicture(drawing.svg) : null
  if (!picture) return null
  // A picture the web view cannot make is one more reason to keep the source.
  const png = await pngOf(picture).catch(() => null)
  if (!png) return null
  return {
    width: Math.ceil(picture.width),
    height: Math.ceil(picture.height),
    png: await base64Of(png),
  }
}
