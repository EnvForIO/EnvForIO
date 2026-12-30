/**
 * How things move, for the whole app; the rules are under "Motion" in
 * envforio-design.md, the times and curves in theme-variables.css.
 *
 * These are animations of the browser, not classes: they are only drawn, the
 * compositor runs them, a new one takes over from the old, and nothing is
 * left on an element when they end.
 */
const NEAR = 8 // px, how far new content comes from
const FAR = '2rem' // and a pane that slides in

interface Tokens {
  in: number // ms
  out: number
  ease: string
}
let known: Tokens | undefined

/** Read once, as asking for a computed style costs a layout. */
function tokens(): Tokens {
  if (known) return known
  const style = getComputedStyle(document.documentElement)
  // The build may write 160ms as .16s.
  const ms = (name: string, usual: number) => {
    const text = style.getPropertyValue(name).trim()
    return (parseFloat(text) || usual) * (/[\d.]s$/.test(text) ? 1000 : 1)
  }
  known = {
    in: ms('--move-in', 160),
    out: ms('--move-out', 120),
    ease: style.getPropertyValue('--ease-move').trim() || 'ease-out',
  }
  return known
}

/** Whether changes are to be shown at once. */
export const isStill = (): boolean =>
  document.hidden ||
  !('animate' in Element.prototype) || // jsdom
  matchMedia('(prefers-reduced-motion: reduce)').matches

/** The side new content comes from. */
export type Side = 'above' | 'below' | 'start' | 'end'

const FROM: Record<Side, string> = {
  above: `translateY(${-NEAR}px)`,
  below: `translateY(${NEAR}px)`,
  start: `translateX(${-NEAR}px)`,
  end: `translateX(${NEAR}px)`,
}

// NOTE: needed also as the end: a keyframe by itself is the end, not the start.
const AS_IT_IS: Keyframe = {}

/** New content in a block that stands still. It can be read, and clicked,
 *  from its first frame. */
export function arrive(content: Iterable<Element>, side: Side): void {
  if (isStill()) return
  const { in: duration, ease: easing } = tokens()
  const from = { transform: FROM[side], opacity: 0.4 }
  for (const element of content)
    element.animate([from, AS_IT_IS], { duration, easing })
}

// ---------------------------------------------------------------------------
// A pane at the end of the page

const LEAVING = 'data-leaving'

/** A pane that has just been put in the page. */
export function slideIn(pane: HTMLElement): void {
  // Closed a moment ago: it goes on from where that one is.
  const leaving = pane.parentElement?.querySelector(`[${LEAVING}]`)
  if (!isStill()) {
    const { transform, opacity } = leaving
      ? getComputedStyle(leaving)
      : { transform: `translateX(${FAR})`, opacity: '0' }
    const { in: duration, ease: easing } = tokens()
    pane.animate([{ transform }, AS_IT_IS], { duration, easing })
    pane.animate([{ opacity }, AS_IT_IS], duration / 2)
  }
  leaving?.remove()
}

/**
 * A pane that is about to be taken out of the page. What slides away is a
 * picture of it, so that its texts are saved, the focus is free and the page
 * has its room at once.
 */
export function slideOut(pane: HTMLElement): void {
  if (isStill()) return
  const { background, boxShadow, borderRadius } = getComputedStyle(pane)
  const picture = pane.cloneNode(true) as HTMLElement
  picture.classList.remove('app-details')
  for (const element of [picture, ...picture.querySelectorAll('*')])
    for (const name of ['id', 'name', 'data-task-details', 'data-task-row'])
      element.removeAttribute(name)
  picture.setAttribute(LEAVING, '')
  picture.setAttribute('aria-hidden', 'true')
  picture.inert = true
  Object.assign(picture.style, {
    position: 'absolute',
    zIndex: '20',
    left: `${pane.offsetLeft}px`,
    top: `${pane.offsetTop}px`,
    width: `${pane.offsetWidth}px`,
    height: `${pane.offsetHeight}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    background,
    boxShadow,
    borderRadius,
  })
  const scrolled = pane.firstElementChild?.scrollTop ?? 0
  pane.parentElement?.append(picture)
  if (picture.firstElementChild) picture.firstElementChild.scrollTop = scrolled

  const { out: duration, ease: easing } = tokens()
  const to = { transform: `translateX(${FAR})` }
  picture.animate([AS_IT_IS, to], { duration, easing, fill: 'forwards' })
  picture.animate([AS_IT_IS, { opacity: 0 }], {
    duration,
    fill: 'forwards',
  }).onfinish = () => picture.remove()
}
