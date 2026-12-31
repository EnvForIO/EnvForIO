/**
 * Runs the picture of a map: pointer, wheel, view and frames. It asks for
 * frames only while something moves; a map at rest costs nothing.
 *
 * How it should feel was learned from d3-zoom (steps by a factor, a quarter
 * of a second), force-graph (a dot is dragged after 5 px, and the motion
 * runs only as long as needed) and sigma.js (a pan runs on a little).
 */
import { LOOK_ATTRIBUTES } from '@/lib/palette'
import {
  isOutside,
  noCaptions,
  placeCaptions,
  setCaptions,
  stepCaptions,
} from './captions'
import { readColours, type ReadColours } from './colours'
import { draw } from './draw'
import type { Picture } from './picture'
import {
  after,
  emptyScene,
  finish,
  hold,
  letGo,
  light,
  dotAt,
  showPicture,
  step,
  unpin,
} from './scene'
import {
  fit,
  glide,
  isSameView,
  SMALLEST,
  wheel,
  zoomAt,
  type Size,
  type View,
} from './viewport'

const DRAG = 5 // px a pointer may move and still click
const ZOOM = 0.075 // s, for the wheel; it glides about four times that long
const TRAVEL = 0.12 // s, for the buttons and a new map
const RUN_ON = 0.11 // s of a pan's speed that it runs on
const ON_TIME = 0.03 // s between two frames
const EDGE = 24 // px from the edge where a dot counts as out of sight
const LEAVE = 70 // ms before a dot left by the pointer goes dark

export interface StageEvents {
  onSelect: (id: string | null) => void
  onPoint: (id: string | null) => void
}

export interface Stage {
  /** `keepsView`: the user may have zoomed in, and it is the same map. */
  show: (picture: Picture, isFast: boolean, keepsView?: boolean) => void
  light: (id: string | null, selected: string | null) => void
  wait: (id: string | null) => void
  resize: (size: Size) => void
  zoom: (factor: number) => void
  /** Moves the map if a dot is out of sight, or under what lies over the
   *  lowest `under` px. */
  reveal: (id: string, under: number) => void
  showAll: () => void
  stop: () => void
}

type Drag =
  | { on: 'map'; x: number; y: number; at: number; vx: number; vy: number }
  | { on: 'dot'; id: string; dx: number; dy: number }

/** Null where there is no canvas to draw on (tests). */
export function createStage(
  canvas: HTMLCanvasElement,
  tip: HTMLElement,
  { onSelect, onPoint }: StageEvents,
  ofDots: ReadColours,
  least = SMALLEST // zoom
): Stage | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const scene = emptyScene()
  const captions = noCaptions()
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const { fontFamily: font } = getComputedStyle(canvas)
  let colours = readColours(canvas, ctx, ofDots)
  let titles = new Map<string, string>()
  let size: Size | null = null
  let view: View = { k: 1, x: 0, y: 0 }
  let target = view
  let pace = TRAVEL
  let isFitted = true // follows the window until the user zooms or moves
  let selected: string | null = null
  let waiting: { id: string; turn: number } | null = null
  let over: string | null = null
  let start: { x: number; y: number; dot: string | null } | null = null
  let drag: Drag | null = null
  let leaving = 0
  let isDropped = false // just put down: its title would be in the way
  let request = 0
  let last = 0
  let curtain = 0 // frames before the first map opens
  let isStill = false // since the last frame
  let isRest = true // the labels fit where the dots are now

  // -------------------------------------------------------------------------
  // Frames

  function frame(now: number) {
    const passed = last === 0 ? 1 / 60 : (now - last) / 1000
    const dt = Math.min(0.05, passed)
    last = now
    if (curtain > 0) {
      // The page is still being put together: let the first map wait for two
      // frames in time, or its opening would stutter.
      curtain = passed > ON_TIME ? 2 : curtain - 1
      request = requestAnimationFrame(frame)
      return
    }
    if (calm.matches) finish(scene)
    let isMoving = calm.matches ? false : step(scene, dt)
    if (isSameView(view, target) || calm.matches) view = target
    else {
      view = glide(view, target, after(dt, pace))
      isMoving = true
    }
    if ((!isMoving && !drag && !isRest) || isOutside(captions, view, size)) {
      isRest = isRest || (!isMoving && !drag)
      placeCaptions(captions, scene, target, size)
    }
    if (stepCaptions(captions, scene.lit, calm.matches ? 1 : dt))
      isMoving = true
    if (waiting && !calm.matches) {
      waiting.turn += dt * 3.4
      isMoving = true
    }
    isStill = !isMoving && !drag
    paint()
    request = isMoving ? requestAnimationFrame(frame) : 0
  }

  function wake() {
    if (request !== 0) return
    last = 0
    request = requestAnimationFrame(frame)
  }

  function paint() {
    if (!ctx || !size) return
    const ratio = devicePixelRatio
    const [width, height] = [size.width, size.height]
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)]
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    draw(ctx, width, height, {
      scene,
      view,
      colours,
      captions: captions.all.values(),
      font,
      selected,
      waiting,
      isStill,
    })
    placeTip()
  }

  // The whole title of the dot under the pointer: a label is cut short, and
  // not every dot has one.
  function placeTip() {
    const body = over === null ? undefined : scene.bodies.get(over)
    const isShown =
      body !== undefined && over !== selected && !drag && !isDropped
    tip.dataset.shown = String(isShown)
    if (!body || !size || !isShown) return
    const x = body.x * view.k + view.x
    const y = body.y * view.k + view.y
    const r = body.r * Math.sqrt(view.k) + (body.isCentre ? 14 : 8)
    const half = tip.offsetWidth / 2 + 8
    const right = size.width - size.covered - half
    const left = Math.max(half, Math.min(x, right))
    const isLow = y + r + 30 + tip.offsetHeight > size.height
    const top = isLow ? y - r - 22 - tip.offsetHeight : y + r + 22
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px) translateX(-50%)`
  }

  // -------------------------------------------------------------------------
  // Views

  function go(to: View, time: number) {
    const hasNewZoom = Math.abs(to.k / target.k - 1) > 0.001
    target = to
    pace = time
    if (hasNewZoom) placeCaptions(captions, scene, target, size)
    wake()
  }

  const all = () =>
    [...scene.bodies.values()]
      .filter(b => !b.isLeaving)
      .map(({ id, goal: { r }, home, isPinned, x, y }) =>
        isPinned ? { id, r, x, y } : { id, r, ...home }
      )

  function showAll(time = TRAVEL) {
    isFitted = true
    if (size && scene.bodies.size > 0) go(fit(all(), size, least), time)
  }

  // -------------------------------------------------------------------------
  // Pointer

  const point = (e: MouseEvent) => {
    const box = canvas.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  const onMap = ({ x, y }: { x: number; y: number }) => ({
    x: (x - view.x) / view.k,
    y: (y - view.y) / view.k,
  })

  function setOver(id: string | null) {
    if (id === over) return
    isDropped = false
    clearTimeout(leaving)
    if (id === null) {
      // Not at once: the pointer may be on its way to the next one.
      over = null
      wake()
      leaving = window.setTimeout(() => onPoint(null), LEAVE)
      return
    }
    over = id
    tip.textContent = titles.get(id) ?? ''
    onPoint(id)
    wake()
  }

  function onDown(e: PointerEvent) {
    if (e.button !== 0) return
    const at = point(e)
    const spot = onMap(at)
    start = { ...at, dot: dotAt(scene, spot.x, spot.y, view.k)?.id ?? null }
    target = view // a touch stops a glide
  }

  function begin(
    e: PointerEvent,
    from: { x: number; y: number },
    id: string | null
  ) {
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
    const body = id === null ? undefined : scene.bodies.get(id)
    const spot = onMap(from)
    drag = body
      ? { on: 'dot', id: body.id, dx: body.x - spot.x, dy: body.y - spot.y }
      : { on: 'map', ...point(e), at: e.timeStamp, vx: 0, vy: 0 }
  }

  function onMove(e: PointerEvent) {
    const at = point(e)
    if (start && !drag && Math.hypot(at.x - start.x, at.y - start.y) > DRAG)
      begin(e, start, start.dot)
    if (drag?.on === 'dot') {
      const spot = onMap(at)
      hold(scene, drag.id, spot.x + drag.dx, spot.y + drag.dy)
      isRest = false
      wake()
    } else if (drag) {
      const dx = at.x - drag.x
      const dy = at.y - drag.y
      const dt = Math.max(1, e.timeStamp - drag.at) / 1000
      view = target = { ...view, x: view.x + dx, y: view.y + dy }
      isFitted = false
      drag = {
        ...at,
        on: 'map',
        at: e.timeStamp,
        vx: drag.vx * 0.6 + (dx / dt) * 0.4,
        vy: drag.vy * 0.6 + (dy / dt) * 0.4,
      }
      wake()
    } else if (!start) {
      const spot = onMap(at)
      const body = dotAt(scene, spot.x, spot.y, view.k)
      canvas.style.cursor = body ? 'pointer' : 'grab'
      setOver(body?.id ?? null)
    }
  }

  function onUp(e: PointerEvent) {
    // On a dot: select it. Beside them: select nothing.
    if (start && !drag && e.type === 'pointerup') onSelect(start.dot)
    if (drag?.on === 'map' && e.timeStamp - drag.at < 60 && !calm.matches)
      go(
        {
          ...view,
          x: view.x + drag.vx * RUN_ON,
          y: view.y + drag.vy * RUN_ON,
        },
        RUN_ON
      )
    if (drag?.on === 'dot') isDropped = true
    letGo(scene)
    start = drag = null
    canvas.style.cursor = 'grab'
    wake()
  }

  function onLeave() {
    if (!drag) setOver(null)
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault()
    if (scene.bodies.size === 0) return
    const { x, y } = point(e)
    isFitted = false
    const to = wheel(target, e, x, y, least)
    // Fingers on a touchpad are smooth already; a glide would lag behind.
    if (to.k === target.k)
      view = { ...view, x: view.x - e.deltaX, y: view.y - e.deltaY }
    go(to, ZOOM)
  }

  const readAgain = () => {
    colours = readColours(canvas, ctx, ofDots)
    wake()
  }
  const contrast = ['(prefers-contrast: more)', '(forced-colors: active)'].map(
    query => matchMedia(query)
  )
  for (const query of contrast) query.addEventListener('change', readAgain)
  const themes = new MutationObserver(readAgain)
  themes.observe(document.documentElement, { attributeFilter: LOOK_ATTRIBUTES })
  canvas.style.cursor = 'grab'
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })

  return {
    show(next, isFast, keepsView = false) {
      titles = new Map(next.dots.map(dot => [dot.id, dot.title]))
      const isFirst = scene.bodies.size === 0
      over = null
      start = drag = null
      showPicture(scene, next, isFast)
      setCaptions(captions, next, (text, px, weight) => {
        ctx.font = `${weight} ${px}px ${font}`
        return ctx.measureText(text).width
      })
      isRest = false
      if (isFitted || !keepsView) showAll()
      if (isFirst) {
        view = target
        curtain = 3
      }
      placeCaptions(captions, scene, target, size)
      wake()
    },
    light(id, chosen) {
      selected = chosen
      light(scene, id)
      wake()
    },
    wait(id) {
      waiting = id === null ? null : { id, turn: -Math.PI / 2 }
      wake()
    },
    resize(next) {
      const isFirst = size === null
      size = next
      if (isFitted) showAll()
      if (isFirst) view = target
      wake()
    },
    zoom(factor) {
      if (!size) return
      isFitted = false
      const x = (size.width - size.covered) / 2
      go(zoomAt(target, factor, x, size.height / 2, least), TRAVEL)
    },
    reveal(id, under) {
      const body = scene.bodies.get(id)
      if (!body || !size) return
      const { x, y } = scene.calmIn > 0 ? body.home : body
      const [left, top] = [x * target.k + target.x, y * target.k + target.y]
      const right = size.width - size.covered
      const bottom = size.height - under
      const isInSight =
        left > EDGE && left < right - EDGE && top > EDGE && top < bottom - EDGE
      if (isInSight) return
      isFitted = false
      go(
        {
          ...target,
          x: target.x + right / 2 - left,
          y: target.y + bottom / 2 - top,
        },
        TRAVEL
      )
    },
    showAll() {
      unpin(scene)
      isRest = false
      showAll()
    },
    stop() {
      cancelAnimationFrame(request)
      clearTimeout(leaving)
      themes.disconnect()
      for (const query of contrast)
        query.removeEventListener('change', readAgain)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('wheel', onWheel)
    },
  }
}
