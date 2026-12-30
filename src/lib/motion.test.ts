import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { arrive, slideIn, slideOut } from './motion'

const animate = vi.fn()
let isReduced = false
let ends: (() => void)[] = []

beforeEach(() => {
  isReduced = false
  ends = []
  animate.mockReset()
  Element.prototype.animate = function (...args: unknown[]) {
    animate(this, ...args)
    return {
      set onfinish(end: () => void) {
        ends.push(end)
      },
    } as unknown as Animation
  }
  vi.spyOn(window, 'matchMedia').mockImplementation(
    () => ({ matches: isReduced }) as MediaQueryList
  )
  document.body.innerHTML = `
    <main><aside class="app-details" data-task-details>
      <textarea id="title"></textarea><i data-task-row="3"></i>
    </aside></main>`
})
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'animate')
})

const pane = () => document.querySelector('.app-details') as HTMLElement
const picture = () => document.querySelector<HTMLElement>('[data-leaving]')

it('starts new content 8 px away and ends it where it is', () => {
  arrive([pane()], 'below')
  expect(animate.mock.calls[0]?.[1]).toEqual([
    { transform: 'translateY(8px)', opacity: 0.4 },
    {}, // without it, the first would be the end
  ])
})

it('lets a picture of the pane leave, which nothing takes for the pane', () => {
  const title = pane().querySelector('textarea') as HTMLTextAreaElement
  title.value = 'half a word'
  slideOut(pane())
  pane().remove() // as React does then
  expect(picture()?.querySelector('textarea')?.value).toBe('half a word')
  expect(picture()?.getAttribute('aria-hidden')).toBe('true')
  expect(
    document.querySelector('[id], [data-task-details], [data-task-row]')
  ).toBeNull()
  ends.forEach(end => end())
  expect(picture()).toBeNull()
})

it('takes the picture away when the pane opens again', () => {
  slideOut(pane())
  slideIn(pane())
  expect(picture()).toBeNull()
})

it('moves nothing with reduced motion', () => {
  isReduced = true
  arrive([pane()], 'below')
  slideIn(pane())
  slideOut(pane())
  expect(animate).not.toHaveBeenCalled()
  expect(picture()).toBeNull()
})
