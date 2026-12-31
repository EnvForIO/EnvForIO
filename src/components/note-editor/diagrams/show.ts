/**
 * A drawing in its box, drawn again when the theme changes; or what is wrong
 * with its source, with the last good drawing, paler, under it.
 */
import i18n from '@/i18n/config'
import type { EditorView } from '@codemirror/view'
import type { Problem } from './drawing'
import { fittedKind } from './kind'
import { madeOf, pictureOf, type Result, sizeOf } from './pictures'
import { onRoom, roomIn } from './room'
import type { Picture } from './safe-svg'
import { onTheme } from './theme'

const TALLEST = 640 // px; a higher one is made smaller as a whole
const PAD = 24 // px, above and below together, as in diagrams.css
const SLOW = 300 // ms before it says that it draws
const SMALLEST = 0.8 // of its size, before it is scrolled instead
const SMALLEST_PIE = 0.6 // its words are larger than others
const TYPING = 250 // ms without a key before it draws again

/** As it stands in the text: never larger than it was drawn. One that is a
 *  little too wide is made smaller, a wider one gets a scroll bar. */
function shown({ width, height }: { width: number; height: number }) {
  const scale = Math.min(1, TALLEST / height)
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  }
}

const leastOf = (source: string) =>
  fittedKind(source) === 'pie' ? SMALLEST_PIE : SMALLEST

/** Before it was ever drawn: about a box a line. */
export function heightOf(source: string, room = 0): number {
  const size = sizeOf(source, room)
  const lines = source.split('\n').length
  return PAD + (size ? shown(size).height : Math.min(TALLEST, 28 * lines))
}

export const addressOf = ({ svg }: Picture) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/** As an <img> the drawing can neither run nor load anything. */
export function imageOf(picture: Picture): HTMLImageElement {
  const image = document.createElement('img')
  image.draggable = false
  image.src = addressOf(picture)
  image.alt = picture.label
    ? i18n.t('diagram.of', { what: picture.label })
    : i18n.t('diagram.name')
  return image
}

export function sentenceOf({ name, values }: Problem): string {
  return i18n.t(`diagram.wrong.${name}`, values ?? {})
}

function explain(problem: Problem): HTMLElement {
  const box = document.createElement('div')
  box.className = 'note-diagram-wrong'
  box.setAttribute('role', 'status')
  const say = (text: string, name = '') => {
    const line = box.appendChild(document.createElement('p'))
    line.className = name
    line.textContent = text
  }
  // Its own lines are counted, as Mermaid does, not the ``` before them.
  const { line } = problem
  if (line !== null) say(i18n.t('diagram.line', { line }), 'is-line')
  say(sentenceOf(problem))
  if (problem.details) {
    const more = box.appendChild(document.createElement('details'))
    const name = more.appendChild(document.createElement('summary'))
    name.textContent = i18n.t('diagram.details')
    more.append(problem.details)
  }
  return box
}

export class Shown {
  private source = ''
  private good: Picture | null = null
  private turn = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly unwatch: (() => void)[]

  constructor(
    readonly view: EditorView,
    readonly box: HTMLElement,
    /** After each change of what is in the box. */
    readonly onShown: (result: Result) => void
  ) {
    this.unwatch = [
      onTheme(() => void this.run()),
      onRoom(view, () => {
        // Most are as wide as their words, whatever the room.
        if (fittedKind(this.source)) void this.run()
      }),
    ]
  }

  /** `isTyped`: waits for a pause. */
  draw(source: string, isTyped = false): void {
    this.source = source
    clearTimeout(this.timer)
    if (isTyped) this.timer = setTimeout(() => void this.run(), TYPING)
    else void this.run()
  }

  private async run(): Promise<void> {
    const turn = ++this.turn
    const room = roomIn(this.view)
    // Not laid out yet; `onRoom` tells when it is.
    if (room === 0 && fittedKind(this.source) && 'ResizeObserver' in window)
      return
    const known = madeOf(this.source, room)
    if (known) return this.show(known)
    const slow = setTimeout(() => {
      if (turn !== this.turn || this.box.childElementCount > 0) return
      this.box.textContent = i18n.t('diagram.drawing')
    }, SLOW)
    const result = await pictureOf(this.source, room)
    clearTimeout(slow)
    if (turn === this.turn) this.show(result)
  }

  private show(result: Result): void {
    const isGood = 'picture' in result
    if (isGood) this.good = result.picture
    this.box.style.minHeight = ''
    this.box.classList.toggle('is-wrong', !isGood)
    const parts: Node[] = isGood ? [] : [explain(result.problem)]
    if (this.good) {
      if (!isGood) {
        const old = document.createElement('p')
        old.className = 'is-quiet'
        old.textContent = i18n.t('diagram.before')
        parts.push(old)
      }
      const scroller = document.createElement('div')
      scroller.className = 'note-diagram-scroll'
      const image = imageOf(this.good)
      const size = shown(this.good)
      Object.assign(image, size)
      image.style.maxWidth = `max(100%, ${size.width * leastOf(this.source)}px)`
      scroller.append(image)
      parts.push(scroller)
    }
    this.box.replaceChildren(...parts)
    this.onShown(result)
  }

  stop(): void {
    this.turn++
    clearTimeout(this.timer)
    for (const unwatch of this.unwatch) unwatch()
  }
}
