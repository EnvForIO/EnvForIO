/**
 * The palettes of Preferences, one for light and one for dark, in every window
 * (`palettes.css`). As with the text size, a copy in localStorage is there
 * before the first paint, so that no window starts in other colours, and tells
 * the others of a change.
 */
import { applyPalettes, applyTheme } from './theme-class'
import type { Theme } from './theme-context'
import type { AppPreferences, Palette } from './tauri-bindings'

const KEYS = { light: 'palette', dark: 'palette-dark' }
const THEME = 'ui-theme' // kept by the ThemeProvider

export type Side = 'light' | 'dark'
export type Palettes = Record<Side, Palette>

const FOR_BOTH: Palette[] = [
  'petrol',
  'cobalt',
  'linen',
  'plum',
  'cocoa',
  'graphite',
]
/** What can be chosen for each side. */
export const PALETTES: Record<Side, Palette[]> = {
  light: FOR_BOTH,
  dark: [...FOR_BOTH, 'onedark'],
}

/** Until there were two, one was for both; Petrol for one not known here. */
function chosen(light?: string | null, dark?: string | null): Palettes {
  const known = (side: Side, name?: string | null) =>
    PALETTES[side].find(one => one === name)
  return {
    light: known('light', light) ?? 'petrol',
    dark: known('dark', dark) ?? known('dark', light) ?? 'petrol',
  }
}

export const palettesOf = (
  preferences?: Pick<AppPreferences, 'palette' | 'dark_palette'>
): Palettes => chosen(preferences?.palette, preferences?.dark_palette)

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
  const showSaved = () =>
    applyPalettes(chosen(saved(KEYS.light), saved(KEYS.dark)))
  showSaved()
  applyTheme((saved(THEME) ?? 'system') as Theme)
  window.addEventListener('storage', event => {
    if (Object.values(KEYS).includes(event.key ?? '')) showSaved()
  })
}

/** Called with the preferences whenever they are read or saved. */
export function rememberPalettes(palettes: Palettes): void {
  applyPalettes(palettes)
  try {
    // Dark first: without it another window would take the light one for both.
    localStorage.setItem(KEYS.dark, palettes.dark)
    localStorage.setItem(KEYS.light, palettes.light)
  } catch {
    // See above.
  }
}

/** What a change of the look shows in, on the root: what draws with colours
 *  it has read, a canvas or a diagram, reads them again. */
export const LOOK_ATTRIBUTES = ['class', 'data-palette', 'data-own-css']
