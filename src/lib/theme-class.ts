/**
 * Puts a theme on the page as the class `light` or `dark`, and the palette
 * chosen for it as `data-palette`, in every window (lib/palette.ts says which).
 *
 * NOTE: with a Windows contrast theme the system says which it is, whatever
 * was chosen here: its background may be black under our light theme, and the
 * colours of dots and charts must be read on it.
 *
 * A change fades over the whole window as one picture (theme-variables.css),
 * so the maps on a canvas change with the rest. Clicks do not arrive while it
 * does; nothing else is moved this way for that reason.
 */
import { isStill } from './motion'
import type { Palettes } from './palette'
import type { Theme } from './theme-context'

const DARK = '(prefers-color-scheme: dark)'
const CONTRAST_THEME = '(forced-colors: active)'

// Also while a transition has yet to put them on.
let wanted: 'light' | 'dark' | null = null
let palettes: Palettes = { light: 'petrol', dark: 'petrol' }
const palette = () => palettes[wanted ?? 'light']

export const paletteFor = (side: keyof Palettes) => palettes[side]

function putOn(): void {
  const root = document.documentElement
  root.setAttribute('data-new-theme', '')
  if (wanted) {
    root.classList.remove('light', 'dark')
    root.classList.add(wanted)
  }
  root.dataset.palette = palette()
  // Reading a style makes it so, without the fades of single controls.
  void getComputedStyle(document.body).color
  root.removeAttribute('data-new-theme')
}

function change(isFirst: boolean): void {
  // The first look of a window is simply there.
  if (isFirst || isStill() || !('startViewTransition' in document))
    return putOn()
  const { ready } = document.startViewTransition(putOn)
  // A second change ends the first; the theme is put on all the same.
  ready.catch(() => undefined)
}

export function applyPalettes(next: Palettes): void {
  const { dataset, classList } = document.documentElement
  palettes = next
  if (dataset.palette === palette()) return
  change(!classList.contains('light') && !classList.contains('dark'))
}

export function applyTheme(theme: Theme): void {
  const isSystems = theme === 'system' || matchMedia(CONTRAST_THEME).matches
  const isDark = isSystems ? matchMedia(DARK).matches : theme === 'dark'
  const { classList } = document.documentElement
  wanted = isDark ? 'dark' : 'light'
  if (classList.contains(wanted)) return
  change(!classList.contains(isDark ? 'light' : 'dark'))
}

/** Applies it, and again when the system changes; returns how to stop. */
export function followTheme(theme: Theme): () => void {
  const apply = () => applyTheme(theme)
  const queries = [matchMedia(DARK), matchMedia(CONTRAST_THEME)]
  apply()
  for (const query of queries) query.addEventListener('change', apply)
  return () => {
    for (const query of queries) query.removeEventListener('change', apply)
  }
}
