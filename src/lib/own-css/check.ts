/**
 * Whether the main window can still be used with the user's own CSS: the ways
 * through the app can be seen, read and clicked. Only what the sheet itself
 * took away counts, so each part that is missing is looked at without it too.
 */
import type { Hidden } from '@/lib/tauri-bindings'
import { withoutSheet } from './sheet'

const LEAST = { width: 24, height: 10, letters: 5 } // px in sight
const FAINT = 0.15 // of opacity: hardly to be seen
const SOLID = 0.85 // nothing shows through
const SAME = 1.25 // the contrast of a text that cannot be read
const BLURRED = 3 // px, words are gone

let pen: CanvasRenderingContext2D | null | undefined

/** Any CSS colour as [r, g, b, a], 0..255. */
function painted(color: string): Uint8ClampedArray | null {
  pen ??= document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true })
  if (!pen) return null
  pen.clearRect(0, 0, 1, 1)
  pen.fillStyle = color
  pen.fillRect(0, 0, 1, 1)
  return pen.getImageData(0, 0, 1, 1).data
}

function luminance(rgb: Uint8ClampedArray): number {
  const [r = 0, g = 0, b = 0] = [...rgb].map(part => {
    const c = part / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const alphaOf = (color: string) => (painted(color)?.[3] ?? 255) / 255

/** The colours in a gradient, as the browser computes it. */
const colorsIn = (image: string) =>
  image.match(/(?:rgba?|color)\([^)]*\)/g) ?? []

/** A picture written into the file: nobody can say here what is on it. */
const hasPicture = (image: string) => /url\(/.test(image)

/** A `::before` or `::after` that lies over or under the rest. */
const isLayer = ({ content, position }: CSSStyleDeclaration) =>
  !['', 'none', 'normal'].includes(content) &&
  ['fixed', 'absolute'].includes(position)

const hasGround = (style: CSSStyleDeclaration) =>
  !['', 'none'].includes(style.backgroundImage) ||
  alphaOf(style.backgroundColor) >= 0.5

/** How much of what is under a filter can be told: 0 for nothing. */
export function seenThrough(filter: string): number {
  let left = 1
  let blur = 0
  for (const [, name, value] of filter.matchAll(/([\w-]+)\(([-\d.]+)/g)) {
    const n = Number(value)
    if (name === 'opacity') left *= Math.min(1, n)
    else if (name === 'blur') blur += n
    else if (name === 'brightness' && (n < FAINT || n > 8)) left = 0
    else if (name === 'contrast' && n < FAINT) left = 0
    else if (name === 'invert' && Math.abs(n - 0.5) < 0.1) left = 0
  }
  return blur >= BLURRED ? 0 : left
}

/** What is left of an element after all that it is in: opacity, filters, and
 *  masks that let nothing through. */
function strengthOf(element: Element): number {
  let left = 1
  for (let at: Element | null = element; at; at = at.parentElement) {
    const { opacity, filter, maskImage } = getComputedStyle(at)
    left *= Number(opacity || 1) * seenThrough(filter ?? '')
    const mask = hasPicture(maskImage ?? '') ? [] : colorsIn(maskImage ?? '')
    if (mask.length > 0) left *= Math.max(...mask.map(alphaOf))
  }
  return left
}

function contrast(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** The colours an element lays under what is in it, half see-through or less;
 *  null where nobody can say: a picture, or a layer of its own behind it. */
function groundsOf(element: Element): Uint8ClampedArray[] | null {
  const { backgroundColor, backgroundImage } = getComputedStyle(element)
  if (hasPicture(backgroundImage)) return null
  for (const name of ['::before', '::after']) {
    const layer = getComputedStyle(element, name)
    if (isLayer(layer) && hasGround(layer)) return null
  }
  return [...colorsIn(backgroundImage), backgroundColor]
    .map(painted)
    .filter(
      color => color !== null && (color[3] ?? 0) >= 128
    ) as Uint8ClampedArray[]
}

/** Whether its words stand out. In doubt they do: to turn off a good sheet is
 *  as bad as to miss a bad one. */
export function isReadable(element: Element): boolean {
  const style = getComputedStyle(element)
  if (parseFloat(style.fontSize) < LEAST.letters) return false
  // Letters that are cut out of a gradient, or known by their shadow.
  if (style.backgroundClip === 'text') return true
  if (colorsIn(style.textShadow).some(color => alphaOf(color) >= 0.5))
    return true
  const ink = painted(style.webkitTextFillColor || style.color)
  if (!ink) return true
  if ((ink[3] ?? 0) < FAINT * 255) return false
  for (let at: Element | null = element; at; at = at.parentElement) {
    const grounds = groundsOf(at)
    if (grounds === null) return true
    if (grounds.length > 0)
      return grounds.some(ground => contrast(ink, ground) >= SAME)
  }
  return true
}

function isInSight(element: Element): boolean {
  const box = element.getBoundingClientRect()
  const width = Math.min(box.right, innerWidth) - Math.max(box.left, 0)
  const height = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)
  return width >= LEAST.width && height >= LEAST.height
}

function hitAt(element: Element): Element | null {
  const { left, top, width, height } = element.getBoundingClientRect()
  const x = Math.min(innerWidth - 1, Math.max(0, left + width / 2))
  const y = Math.min(innerHeight - 1, Math.max(0, top + height / 2))
  return document.elementFromPoint(x, y)
}

// ---------------------------------------------------------------------------
// What is asked of a part. Each is compared by itself: under a dialog of ours
// a part takes no clicks, but must still be seen.

const isSeen = (element: Element): boolean =>
  isInSight(element) &&
  getComputedStyle(element).visibility !== 'hidden' &&
  strengthOf(element) >= FAINT

function isSolid(style: CSSStyleDeclaration): boolean {
  if (Number(style.opacity || 1) < SOLID) return false
  // It only tints what is under it, or lets it through where a picture says.
  if (!['', 'normal'].includes(style.mixBlendMode)) return false
  if (!['', 'none'].includes(style.maskImage)) return false
  const image = hasPicture(style.backgroundImage)
    ? []
    : colorsIn(style.backgroundImage)
  return (
    alphaOf(style.backgroundColor) >= SOLID ||
    (image.length > 0 && image.every(color => alphaOf(color) >= SOLID)) ||
    seenThrough(style.backdropFilter ?? '') < FAINT
  )
}

/** Nothing solid lies over it, also not what lets clicks through. */
function isUncovered(element: Element): boolean {
  const all = new CSSStyleSheet()
  all.replaceSync(
    ':is(*, #a#a#a), :is(*, #a#a#a)::before, :is(*, #a#a#a)::after { pointer-events: auto !important }'
  )
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, all]
  try {
    const over = hitAt(element)
    if (!over || element.contains(over)) return true
    const boxes = ['::before', '::after'].map(name =>
      getComputedStyle(over, name)
    )
    const isAround = over.contains(element)
    return !(
      boxes.some(style => isLayer(style) && isSolid(style)) ||
      (!isAround && isSolid(getComputedStyle(over)))
    )
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      one => one !== all
    )
  }
}

const takesClicks = (element: Element) => element.contains(hitAt(element))

/** Not cut away: a large part is there at one of nine places, maybe under
 *  something else. */
function isUncut(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect()
  const shares = [0.1, 0.5, 0.9]
  return shares.some(x =>
    shares.some(y =>
      document
        .elementsFromPoint(left + width * x, top + height * y)
        .some(layer => element.contains(layer))
    )
  )
}

type Test = (element: Element) => boolean

const first = (selector: string, test: Test) => (): boolean => {
  const element = document.querySelector(selector)
  return !element || test(element)
}

/** Any text of a note will do: to fade the others is a matter of taste. */
const aLine = (test: Test) => (): boolean => {
  const lines = [...document.querySelectorAll('.note-pane .cm-line')].filter(
    line => {
      // The editor draws more lines than its box shows.
      const box = line.closest('.cm-scroller')?.getBoundingClientRect()
      const { top, bottom } = line.getBoundingClientRect()
      const middle = (top + bottom) / 2
      const isShown = box && middle > box.top && middle < box.bottom
      return isShown && line.textContent.trim() !== ''
    }
  )
  return lines.length === 0 || lines.some(test)
}

const SETTINGS = '[data-way="settings"]'
const TESTS: [Hidden, () => boolean][] = [
  ['Settings', first(SETTINGS, isSeen)],
  ['Settings', first(SETTINGS, isReadable)],
  ['Settings', first(SETTINGS, isUncovered)],
  ['Settings', first(SETTINGS, takesClicks)],
  ['Sidebar', first('.app-sidebar', isSeen)],
  ['Bar', first('.app-bar', isSeen)],
  ['Bar', first('.app-bar', isUncut)],
  ['Notes', first('.note-pane .cm-content', isSeen)],
  ['Notes', aLine(line => isSeen(line) && isReadable(line))],
  ['Notes', aLine(isUncovered)],
  ['Page', first('.app-page', isSeen)],
  ['Page', first('.app-page', isUncut)],
]

/** The tests that fail without the sheet too, since the last fresh look. */
let excused = new Set<number>()

/** What the sheet has taken away, if anything. `isFresh`: the page is another
 *  one; else what was found to be no fault of the sheet is not tried again,
 *  as taking the sheet off for a moment starts its animations anew. */
export function hiddenPart(isFresh = true): Hidden | null {
  if (isFresh) excused = new Set()
  for (const [i, [part, isFine]] of TESTS.entries()) {
    if (isFine()) excused.delete(i)
    else if (!excused.has(i)) {
      if (withoutSheet(isFine)) return part
      excused.add(i)
    }
  }
  return null
}
