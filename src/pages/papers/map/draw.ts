/**
 * Draws a scene on a canvas: soft fields first, which run together where
 * papers belong together, then the lines, the papers and their labels.
 */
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
const FIELD = 62 // around each circle, at zoom 1
const BOW = 0.08 // of a line's length
const LIT = 0.85 // opacity of a lit line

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
  for (const body of bodies) drawField(ctx, body, picture)
  for (const line of scene.lines) drawLine(ctx, line, picture)
  for (const body of bodies) drawPaper(ctx, body, picture)
  for (const caption of captions) drawLabel(ctx, caption, picture)
}

const onScreen = ({ x, y }: { x: number; y: number }, view: View) => ({
  x: x * view.k + view.x,
  y: y * view.k + view.y,
})

/** A disc that fades out from `inner` to `outer`. */
function glow(
  ctx: CanvasRenderingContext2D,
  { x, y }: { x: number; y: number },
  inner: number,
  outer: number,
  colour: Rgb,
  alpha: number
) {
  const fill = ctx.createRadialGradient(x, y, inner, x, y, outer)
  fill.addColorStop(0, css(colour, alpha))
  fill.addColorStop(0.5, css(colour, alpha * 0.45))
  fill.addColorStop(1, css(colour, 0))
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(x, y, outer, 0, TURN)
  ctx.fill()
}

function drawField(
  ctx: CanvasRenderingContext2D,
  body: Body,
  picture: Picture
) {
  const { view, colours } = picture
  const alpha =
    (colours.isDark ? 0.1 : 0.115) * body.shown * (0.35 + 0.65 * body.light)
  if (alpha < 0.004) return
  const radius = (FIELD + body.r) * view.k * body.shown
  glow(
    ctx,
    onScreen(body, view),
    0,
    radius,
    colourOf(body.tone, picture.colours),
    alpha
  )
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  line: Thread,
  picture: Picture
) {
  const { scene, view } = picture
  const from = scene.bodies.get(line.a)
  const to = scene.bodies.get(line.b)
  if (!from || !to) return
  const rest = line.isStrong ? 0.2 + 0.45 * line.strength ** 1.5 : 0
  const dimmed = rest * Math.min(from.light, to.light)
  const alpha =
    line.shown * from.shown * to.shown * (dimmed + (LIT - dimmed) * line.lit)
  if (alpha < 0.01) return

  // Bowed gently towards the middle of the map, as if tied there.
  const x = (from.x + to.x) / 2
  const y = (from.y + to.y) / 2
  const across = { x: from.y - to.y, y: to.x - from.x }
  const side = across.x * x + across.y * y > 0 ? -1 : 1
  const bow = onScreen(
    { x: x + side * BOW * 2 * across.x, y: y + side * BOW * 2 * across.y },
    view
  )
  const a = onScreen(from, view)
  const b = onScreen(to, view)
  // From the colour of one paper to that of the other.
  const stroke = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
  stroke.addColorStop(0, css(colourOf(from.tone, picture.colours), alpha))
  stroke.addColorStop(1, css(colourOf(to.tone, picture.colours), alpha))
  ctx.strokeStyle = stroke
  ctx.lineWidth = 0.9 + 1.9 * line.strength ** 2 + 0.6 * line.lit
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.quadraticCurveTo(bow.x, bow.y, b.x, b.y)
  ctx.stroke()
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
  if (body.isCentre)
    glow(ctx, { x, y }, r * 0.8, r + 34, colours.accent, 0.36 * alpha)
  if (isOwn) glow(ctx, { x, y }, r, r + 17, colours.own, 0.4 * alpha)
  // The lines end a little before the paper.
  disc(0, 0, r + 1.75, css(colours.background, Math.min(1, body.shown * 1.5)))
  disc(0, 0, r, css(colourOf(body.tone, picture.colours), alpha))

  let edge = r + 4
  if (body.isCentre) {
    ring(edge, css(colours.accent, alpha))
    edge += 4
  }
  if (isOwn) {
    ring(edge, css(colours.own, alpha))
    if (body.ownership === 'notes') {
      const at = edge * Math.SQRT1_2
      disc(at, -at, 6, css(colours.background, alpha))
      disc(at, -at, 4.25, css(colours.own, alpha))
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
