import { afterEach, expect, it, vi } from 'vitest'
import { applyTheme } from './theme-class'

const system = (...on: string[]) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: on.some(name => query.includes(name)),
  }))
const shown = () => document.documentElement.className

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.className = ''
})

it('shows the chosen theme, or the system’s', () => {
  system('dark')
  applyTheme('light')
  expect(shown()).toBe('light')
  applyTheme('system')
  expect(shown()).toBe('dark')
})

it('goes by the system in a contrast theme, whatever was chosen', () => {
  system('dark', 'forced-colors')
  applyTheme('light')
  expect(shown()).toBe('dark')
  system('forced-colors')
  applyTheme('dark')
  expect(shown()).toBe('light')
})

it('fades a change, not the first look, and ends with the last one chosen', () => {
  const updates: (() => void)[] = []
  const start = vi.fn((update: () => void) => {
    updates.push(update) // the browser calls it a frame later
    return { ready: Promise.resolve() }
  })
  Object.assign(document, { startViewTransition: start })
  Object.assign(Element.prototype, { animate: vi.fn() })
  system()
  applyTheme('light')
  expect(start).not.toHaveBeenCalled()
  applyTheme('dark')
  expect(shown()).toBe('light')
  applyTheme('light') // before the first was put on
  updates.forEach(update => update())
  expect(shown()).toBe('light')

  system('reduced-motion')
  applyTheme('dark')
  expect(shown()).toBe('dark')
  expect(start).toHaveBeenCalledTimes(1)
  Reflect.deleteProperty(document, 'startViewTransition')
  Reflect.deleteProperty(Element.prototype, 'animate')
})
