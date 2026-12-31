import { afterEach, expect, it } from 'vitest'
import { palettesOf, rememberPalettes, startColours } from './palette'
import { applyTheme } from './theme-class'

const root = document.documentElement
const shown = () => root.dataset.palette

afterEach(() => {
  localStorage.clear()
  applyTheme('light')
  delete root.dataset.palette
})

it('starts light or dark as it was, not only once it is drawn', () => {
  localStorage.setItem('ui-theme', 'dark')
  startColours()
  expect(root.className).toBe('dark')
  root.className = ''
})

it('is there at the next start, before the preferences are read', () => {
  rememberPalettes({ light: 'plum', dark: 'onedark' })
  delete root.dataset.palette
  startColours()
  expect(shown()).toBe('plum')
})

it('starts dark in the palette for dark, before anything is drawn', () => {
  rememberPalettes({ light: 'plum', dark: 'onedark' })
  localStorage.setItem('ui-theme', 'dark')
  delete root.dataset.palette
  root.className = ''
  startColours()
  expect([root.className, shown()]).toEqual(['dark', 'onedark'])
})

it('takes the one palette of older settings for both, also at the start', () => {
  expect(palettesOf({ palette: 'cocoa' })).toEqual({
    light: 'cocoa',
    dark: 'cocoa',
  })
  localStorage.setItem('palette', 'cocoa')
  startColours()
  applyTheme('light')
  expect(shown()).toBe('cocoa')
  applyTheme('dark')
  expect(shown()).toBe('cocoa')
})

it('changes to the palette of the side with light and dark', () => {
  rememberPalettes({ light: 'linen', dark: 'onedark' })
  applyTheme('dark')
  expect(shown()).toBe('onedark')
  applyTheme('light')
  expect(shown()).toBe('linen')
  rememberPalettes({ light: 'linen', dark: 'plum' })
  expect(shown()).toBe('linen')
})

it('has Petrol where a palette is not for that side, or not known', () => {
  expect(palettesOf()).toEqual({ light: 'petrol', dark: 'petrol' })
  expect(palettesOf({ palette: 'onedark', dark_palette: null })).toEqual({
    light: 'petrol',
    dark: 'onedark',
  })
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
  applyTheme('dark')
  localStorage.setItem('palette-dark', 'onedark')
  window.dispatchEvent(new StorageEvent('storage', { key: 'palette-dark' }))
  expect(shown()).toBe('onedark')
})
