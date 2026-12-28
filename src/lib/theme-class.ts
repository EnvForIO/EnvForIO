/**
 * Puts a theme on the page as the class `light` or `dark`, in every window.
 *
 * NOTE: with a Windows contrast theme the system says which it is, whatever
 * was chosen here: its background may be black under our light theme, and the
 * colours of dots and charts must be read on it.
 */
import type { Theme } from './theme-context'

const DARK = '(prefers-color-scheme: dark)'
const CONTRAST_THEME = '(forced-colors: active)'

export function applyTheme(theme: Theme): void {
  const isSystems = theme === 'system' || matchMedia(CONTRAST_THEME).matches
  const isDark = isSystems ? matchMedia(DARK).matches : theme === 'dark'
  const { classList } = document.documentElement
  classList.remove('light', 'dark')
  classList.add(isDark ? 'dark' : 'light')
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
