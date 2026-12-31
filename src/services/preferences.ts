import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { emit, listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import { errorText, isError } from '@/api/error-text'
import i18n from '@/i18n/config'
import { logger } from '@/lib/logger'
import { NORMAL, rememberNoteText } from '@/lib/note-text'
import { notice } from '@/lib/notice'
import { palettesOf, rememberPalettes } from '@/lib/palette'
import { rememberStartPage } from '@/lib/sidebar-pages'
import { rememberTextSize } from '@/lib/text-size'
import { commands, type AppPreferences } from '@/lib/tauri-bindings'

// Query keys for preferences
export const preferencesQueryKeys = {
  all: ['preferences'] as const,
  preferences: () => [...preferencesQueryKeys.all] as const,
}

const PREFERENCES_CHANGED = 'preferences-changed'

/** Reload preferences when another window saves them. Used by the widget windows. */
export function usePreferencesSync(): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    const unlisten = listen(PREFERENCES_CHANGED, () => {
      void queryClient.invalidateQueries({ queryKey: preferencesQueryKeys.all })
    })
    return () => {
      void unlisten.then(stop => stop())
    }
  }, [queryClient])
}

const isMainWindow = () => !new URLSearchParams(location.search).has('window')

// TanStack Query hooks following the architectural patterns
export function usePreferences() {
  return useQuery({
    queryKey: preferencesQueryKeys.preferences(),
    queryFn: async (): Promise<AppPreferences> => {
      logger.debug('Loading preferences from backend')
      const result = await commands.loadPreferences()

      if (result.status === 'error') {
        logger.warn('Failed to load preferences', { error: result.error })
        // Perhaps another program holds the file: asked again, and until then
        // nothing can be changed, as that would write the defaults over it.
        if (!isError(result.error, 'error.preferences.damaged'))
          throw result.error
        // Rust keeps a copy of it before it writes a new one.
        if (isMainWindow())
          notice(errorText(result.error), { id: 'preferences-damaged' })
        return {
          theme: 'system',
          quick_pane_shortcut: null,
          language: null,
          duo_style: {
            material: 'translucent',
            font: 'system',
            text_size: 'medium',
          },
          check_for_updates: false,
          start_page: 'myDay',
          text_size: 'default',
          select_tools: true,
          palette: 'petrol',
          dark_palette: null,
          note_text: NORMAL,
        }
      }

      logger.info('Preferences loaded successfully', {
        preferences: result.data,
      })
      rememberStartPage(result.data.start_page ?? 'myDay')
      rememberTextSize(result.data.text_size ?? 'default')
      // Only the main window, which changes them. Another one reads them a
      // moment after a change, and would put an older look back over a newer
      // one; it follows the main window by the copies in localStorage.
      if (isMainWindow()) {
        rememberPalettes(palettesOf(result.data))
        rememberNoteText(result.data.note_text ?? NORMAL)
      }
      return result.data
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    gcTime: 1000 * 60 * 10, // 10 minutes
  })
}

export function useSavePreferences() {
  const queryClient = useQueryClient()

  return useMutation({
    // One after the other: each writes the whole file.
    scope: { id: 'preferences' },
    mutationFn: async (preferences: AppPreferences) => {
      logger.debug('Saving preferences to backend', { preferences })
      const result = await commands.savePreferences(preferences)

      if (result.status === 'error') {
        logger.error('Failed to save preferences', {
          error: result.error,
          preferences,
        })
        toast.error(i18n.t('save.failed', { why: errorText(result.error) }))
        throw result.error
      }

      rememberStartPage(preferences.start_page ?? 'myDay')
      rememberTextSize(preferences.text_size ?? 'default')
      rememberPalettes(palettesOf(preferences))
      rememberNoteText(preferences.note_text ?? NORMAL)
      logger.info('Preferences saved successfully')
    },
    onSuccess: (_, preferences) => {
      // Update the cache with the new preferences
      queryClient.setQueryData(preferencesQueryKeys.preferences(), preferences)
      // Other windows (the Todo Duo widgets) have their own cache.
      void emit(PREFERENCES_CHANGED)
      logger.info('Preferences cache updated')
    },
  })
}
