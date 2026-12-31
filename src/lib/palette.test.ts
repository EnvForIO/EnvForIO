import { afterEach, expect, it } from 'vitest'
import { rememberPalette, startColours } from './palette'

const root = document.documentElement
const shown = () => root.dataset.palette

afterEach(() => {
  localStorage.clear()
  delete root.dataset.palette
})

it('starts light or dark as it was, not only once it is drawn', () => {
  localStorage.setItem('ui-theme', 'dark')
  startColours()
  expect(root.className).toBe('dark')
  root.className = ''
})

it('is there at the next start, before the preferences are read', () => {
  rememberPalette('plum')
  delete root.dataset.palette
  startColours()
  expect(shown()).toBe('plum')
})

it('follows another window, and shows Petrol for one it does not know', () => {
  startColours()
  expect(shown()).toBe('petrol')
  localStorage.setItem('palette', 'cocoa')
  window.dispatchEvent(new StorageEvent('storage', { key: 'palette' }))
  expect(shown()).toBe('cocoa')
  localStorage.setItem('palette', 'of a newer version')
  window.dispatchEvent(new StorageEvent('storage', { key: 'palette' }))
  expect(shown()).toBe('petrol')
})
