/** Draws a scene on a canvas: the lines, then the papers and their labels. */
import type { Body, Scene, Thread } from './scene'
import { colourOf, css, type Colours, type Rgb } from './shade'
import type { View } from './viewport'

export interface Caption {
  id: string
  text: string
  size: number // px
  weight: number
  strength: number // of its colour, 0..1
  shown: number // 0..1
  x: number // from the middle of its paper, px
  y: number
}

export interface Picture {
  scene: Scene
  view: View
  colours: Colours
  captions: Iterable<Caption>
  font: string
  selected: string | null
  waiting: { id: string; turn: number } | null // its map is being read
}

const TURN = 2 * Math.PI
const LIT = 0.75 // opacity of a lit line

export function draw(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  picture: Picture
): void {
  const { scene, captions } = picture
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  // The lit ones last, so nothing dimmed lies over them.
  const bodies = [...scene.bodies.values()].sort(
    (a, b) => a.light - b.light || b.r - a.r
  )
  for (const line of scene.lines) drawLine(ctx, line, picture)
  for (const body of bodies) drawPaper(ctx, body, picture)
  for (const caption of captions) drawLabel(ctx, caption, picture)
}

const onScreen = ({ x, y }: { x: number; y: number }, view: View) => ({
  x: x * view.k + view.x,
  y: y * view.k + view.y,
})

function drawLine(
  ctx: CanvasRenderingContext2D,
  line: Thread,
  { scene, view, colours }: Picture
) {
  const from = scene.bodies.get(line.a)
  const to = scene.bodies.get(line.b)
  if (!from || !to) return
  const dimmed = (0.09 + 0.25 * line.weight) * Math.min(from.light, to.light)
  const shown = line.shown * from.shown * to.shown
  const a = onScreen(from, view)
  const b = onScreen(to, view)
  const stroke = (colour: Rgb, alpha: number, lineWidth: number) => {
    if (alpha < 0.01) return
    ctx.strokeStyle = css(colour, alpha)
    ctx.lineWidth = lineWidth
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  stroke(colours.text, shown * dimmed * (1 - line.lit), 1)
  stroke(colours.accent, shown * LIT * line.lit, 1.5)
}

function drawPaper(
  ctx: CanvasRenderingContext2D,
  body: Body,
  picture: Picture
) {
  const { view, colours, selected, waiting } = picture
  const alpha = body.shown * body.light
  if (alpha < 0.01) return
  const { x, y } = onScreen(body, view)
  const r = body.r * Math.sqrt(view.k) * (0.35 + 0.65 * body.shown)
  const disc = (dx: number, dy: number, radius: number, fill: string) => {
    ctx.beginPath()
    ctx.arc(x + dx, y + dy, radius, 0, TURN)
    ctx.fillStyle = fill
    ctx.fill()
  }
  const ring = (radius: number, colour: string, from = 0, to = TURN) => {
    ctx.beginPath()
    ctx.arc(x, y, radius, from, to)
    ctx.strokeStyle = colour
    ctx.lineWidth = 2
    ctx.stroke()
  }

  const isOwn = body.ownership !== 'none'
  if (body.isCentre) disc(0, 0, r + 11, css(colours.accent, 0.16 * alpha))
  // The lines end a little before the paper.
  disc(0, 0, r + 1.75, css(colours.background, Math.min(1, body.shown * 1.5)))
  disc(0, 0, r, css(colourOf(body.tone, picture.colours), alpha))

  let edge = r + 3.5
  if (isOwn) {
    ring(edge, css(colours.text, alpha))
    if (body.ownership === 'notes') {
      const at = edge * Math.SQRT1_2
      disc(at, -at, 6, css(colours.background, alpha))
      disc(at, -at, 4.5, css(colours.text, alpha))
    }
    edge += 4
  }
  if (body.id === waiting?.id)
    ring(edge, css(colours.accent), waiting.turn, waiting.turn + 1.7)
  else if (body.id === selected) ring(edge, css(colours.accent, alpha))
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  caption: Caption,
  { scene, view, colours, font }: Picture
) {
  const body = scene.bodies.get(caption.id)
  if (!body) return
  // Later than its paper, so an opening map does not flicker with text.
  const alpha = caption.shown * body.shown ** 3 * body.light
  if (alpha < 0.02) return
  const at = onScreen(body, view)
  const isLit = scene.lit === caption.id
  ctx.font = `${isLit ? 600 : caption.weight} ${caption.size}px ${font}`
  ctx.lineWidth = 3.5
  ctx.strokeStyle = css(colours.background, 0.75 * alpha)
  ctx.strokeText(caption.text, at.x + caption.x, at.y + caption.y)
  ctx.fillStyle = css(colours.text, alpha * (isLit ? 1 : caption.strength))
  ctx.fillText(caption.text, at.x + caption.x, at.y + caption.y)
}
