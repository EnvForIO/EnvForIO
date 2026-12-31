/**
 * The palette of Preferences, in every window (`palettes.css`). As with the
 * text size, a copy in localStorage is there before the first paint, so that
 * no window starts in other colours, and tells the others of a change.
 */
import { applyPalette, applyTheme } from './theme-class'
import type { Theme } from './theme-context'
import type { Palette } from './tauri-bindings'

const KEY = 'palette'
const THEME = 'ui-theme' // kept by the ThemeProvider

export const PALETTES: Palette[] = [
  'petrol',
  'cobalt',
  'linen',
  'plum',
  'cocoa',
  'graphite',
]

/** Shows the colours of last time, light or dark too, and follows the other
 *  windows from then on. */
export function startColours(): void {
  const saved = (key: string) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null // they come with the preferences, a moment later
    }
  }
  const showSaved = () => {
    const name = saved(KEY)
    applyPalette(PALETTES.find(one => one === name) ?? 'petrol')
  }
  showSaved()
  applyTheme((saved(THEME) ?? 'system') as Theme)
  window.addEventListener('storage', event => {
    if (event.key === KEY) showSaved()
  })
}

/** Called with the preferences whenever they are read or saved. */
export function rememberPalette(palette: Palette): void {
  applyPalette(palette)
  try {
    localStorage.setItem(KEY, palette)
  } catch {
    // See above.
  }
}

/** What a change of the look shows in, on the root: what draws with colours
 *  it has read, a canvas or a diagram, reads them again. */
export const LOOK_ATTRIBUTES = ['class', 'data-palette', 'data-own-css']
