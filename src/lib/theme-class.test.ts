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
