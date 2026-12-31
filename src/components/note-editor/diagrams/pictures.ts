/**
 * The drawings made so far, by source and theme, so that one scrolled back
 * into sight is there at once and as high as it was.
 */
import type { Problem } from './drawing'
import { draw, hurry, isLasting } from './engine'
import { widthFor } from './kind'
import { type Picture, safePicture } from './safe-svg'
import { themeKey, themeNow } from './theme'

export type Result = { picture: Picture } | { problem: Problem }

const MOST = 200 // drawings kept; the oldest go

const made = new Map<string, Result>()
const running = new Map<string, Promise<Result>>()
/** Of any theme, and kept when the drawing is not: for its height. */
const sizes = new Map<string, { width: number; height: number }>()

const keyOf = (source: string, width: number) =>
  `${width}\n${themeKey(themeNow())}\n${source}`

/** `room`: how wide the text is that it stands in, px. */
export const madeOf = (source: string, room: number) =>
  made.get(keyOf(source, widthFor(source, room)))
export const sizeOf = (source: string, room: number) =>
  sizes.get(`${widthFor(source, room)}\n${source}`)

async function make(
  source: string,
  width: number,
  key: string,
  isSeen: boolean
) {
  const drawing = await draw(source, themeNow(), width, isSeen)
  const picture = 'svg' in drawing ? safePicture(drawing.svg) : null
  const result: Result = picture
    ? { picture }
    : {
        problem:
          'problem' in drawing
            ? drawing.problem
            : { name: 'unsafe', line: null },
      }
  running.delete(key)
  if (picture)
    sizes.set(`${width}\n${source}`, {
      width: picture.width,
      height: picture.height,
    })
  // What failed for a reason of its own may work the next time.
  if (!isLasting(drawing)) return result
  made.set(key, result)
  const [oldest] = made.keys()
  if (made.size > MOST && oldest !== undefined) made.delete(oldest)
  return result
}

export function pictureOf(
  source: string,
  room: number,
  isSeen = true
): Promise<Result> {
  const width = widthFor(source, room)
  const key = keyOf(source, width)
  const known = made.get(key)
  if (known) return Promise.resolve(known)
  const going = running.get(key)
  if (going) {
    if (isSeen) hurry(source)
    return going
  }
  const work = make(source, width, key, isSeen)
  running.set(key, work)
  return work
}
