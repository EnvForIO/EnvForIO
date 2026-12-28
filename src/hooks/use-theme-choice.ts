/** The colour theme, and changing it: at once here, and kept in Preferences. */
import { usePreferences, useSavePreferences } from '@/services/preferences'
import type { Theme } from '@/lib/theme-context'
import { useTheme } from './use-theme'

export function useThemeChoice() {
  const { theme, setTheme } = useTheme()
  const { data: preferences } = usePreferences()
  const { mutate: save, isPending } = useSavePreferences()
  const chooseTheme = (next: Theme) => {
    setTheme(next)
    if (preferences) save({ ...preferences, theme: next })
  }
  return { theme, chooseTheme, isPending }
}
