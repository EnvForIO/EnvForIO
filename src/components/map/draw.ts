/** Draws a scene on a canvas: the lines, then the dots and their labels. */
import type { Body, Scene, Thread } from './scene'
import { css, type Colours, type Rgb } from './colours'
import type { View } from './viewport'

export interface Caption {
  id: string
  lines: string[]
  line: number // px, the height of one
  size: number // px
  weight: number
  strength: number // of its colour, 0..1
  shown: number // 0..1
  x: number // from the middle of its dot, px
  y: number
}

export interface Frame {
  scene: Scene
  view: View
  colours: Colours
  captions: Iterable<Caption>
  font: string
  selected: string | null
  waiting: { id: string; turn: number } | null // its map is being read
  isStill: boolean // nothing moves: names stand on whole pixels, so are sharp
}

const TURN = 2 * Math.PI
const LIT = 0.75 // opacity of a lit line
const BESIDE = 24 // px, what a dot has around it: rings, a glow
const LABEL = 260 // px from a dot to the far end of its name, at most
const READABLE = 0.6 // of a name's strength, whatever fades

/** How much a dot fades: not beyond what more contrast asks for. */
const lightOf = (body: Body, colours: Colours) =>
  Math.max(body.light, colours.lines)

export function draw(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  picture: Frame
): void {
  const { scene, captions } = picture
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const isInSight = ({ x, y }: { x: number; y: number }, by: number) =>
    x > -by && x < width + by && y > -by && y < height + by
  const { view } = picture
  // The lit ones last, so nothing dimmed lies over them.
  const bodies = [...scene.bodies.values()]
    .filter(body => isInSight(onScreen(body, view), BESIDE + body.r * view.k))
    .sort((a, b) => a.light - b.light || b.r - a.r)
  for (const line of scene.lines) {
    const from = scene.bodies.get(line.a)
    const to = scene.bodies.get(line.b)
    if (!from || !to) continue
    const [a, b] = [onScreen(from, view), onScreen(to, view)]
    const isBeside =
      Math.max(a.x, b.x) < 0 ||
      Math.min(a.x, b.x) > width ||
      Math.max(a.y, b.y) < 0 ||
      Math.min(a.y, b.y) > height
    if (!isBeside) drawLine(ctx, { line, from, to, a, b }, picture.colours)
  }
  for (const body of bodies) drawDot(ctx, body, picture)
  for (const caption of captions) {
    const body = scene.bodies.get(caption.id)
    if (caption.shown < 0.01 || !body) continue
    const at = onScreen(body, view)
    if (isInSight(at, LABEL)) drawLabel(ctx, caption, body, picture)
  }
}

const onScreen = ({ x, y }: { x: number; y: number }, view: View) => ({
  x: x * view.k + view.x,
  y: y * view.k + view.y,
})

interface Point {
  x: number
  y: number
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  {
    line,
    from,
    to,
    a,
    b,
  }: { line: Thread; from: Body; to: Body; a: Point; b: Point }, // on screen
  colours: Colours
) {
  const dimmed =
    Math.max(line.ink, colours.lines * line.least) *
    Math.min(lightOf(from, colours), lightOf(to, colours))
  const shown = line.shown * from.shown * to.shown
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

function drawDot(ctx: CanvasRenderingContext2D, body: Body, picture: Frame) {
  const { view, colours, selected, waiting } = picture
  const alpha = body.shown * lightOf(body, colours)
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

  if (body.isCentre) disc(0, 0, r + 11, css(colours.accent, 0.16 * alpha))
  // The lines end a little before the dot.
  disc(0, 0, r + 1.75, css(colours.background, Math.min(1, body.shown * 1.5)))
  if (body.isHollow) ring(Math.max(0, r - 1), css(colours.of(body), alpha))
  else disc(0, 0, r, css(colours.of(body), alpha))

  let edge = r + 3.5
  if (body.hasRing) {
    ring(edge, css(colours.text, alpha))
    edge += 4
  }
  if (body.id === waiting?.id)
    ring(edge, css(colours.accent), waiting.turn, waiting.turn + 1.7)
  else if (body.id === selected) ring(edge, css(colours.accent, body.shown))
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  caption: Caption,
  body: Body,
  { scene, view, colours, font, isStill }: Frame
) {
  // Later than its dot, so an opening map does not flicker with text.
  // Its name fades less than the dot, so it can still be read.
  const light = READABLE + (1 - READABLE) * lightOf(body, colours)
  const alpha = caption.shown * body.shown ** 3 * light
  if (alpha < 0.02) return
  const at = onScreen(body, view)
  const isLit = scene.lit === caption.id
  ctx.font = `${isLit ? 600 : caption.weight} ${caption.size}px ${font}`
  ctx.lineWidth = 3.5
  ctx.strokeStyle = css(colours.background, 0.75 * alpha)
  const strength = isLit ? 1 : Math.max(caption.strength, colours.lines)
  ctx.fillStyle = css(colours.text, alpha * strength)
  const whole = (px: number) =>
    isStill ? Math.round(px * devicePixelRatio) / devicePixelRatio : px
  const lines = caption.lines.map((text, i) => ({
    text,
    x: whole(at.x + caption.x - ctx.measureText(text).width / 2),
    y: whole(at.y + caption.y + i * caption.line),
  }))
  // All outlines first, or one would cut into the line above it.
  for (const { text, x, y } of lines) ctx.strokeText(text, x, y)
  for (const { text, x, y } of lines) ctx.fillText(text, x, y)
}
