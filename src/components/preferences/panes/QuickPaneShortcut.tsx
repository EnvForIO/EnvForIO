/**
 * The quick pane's global shortcut: change it, and read here why it does not
 * work. Another program may hold it already, at startup or when picking a new
 * one; a refused change leaves the old shortcut working (`quick_pane.rs`).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { logger } from '@/lib/logger'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { commands, type ShortcutProblem } from '@/lib/tauri-bindings'
import { usePreferences, useSavePreferences } from '@/services/preferences'
import { ShortcutPicker } from '../ShortcutPicker'

const PROBLEM_KEY = ['quick-pane-shortcut-problem'] as const

export function QuickPaneShortcut() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: preferences } = usePreferences()
  const savePreferences = useSavePreferences()
  const [refused, setRefused] = useState<{
    shortcut: string
    problem: ShortcutProblem
  } | null>(null)

  // Falls back to DEFAULT_QUICK_PANE_SHORTCUT in src-tauri/src/types.rs.
  const { data: defaultShortcut = 'CommandOrControl+Shift+.' } = useQuery({
    queryKey: ['default-quick-pane-shortcut'],
    queryFn: () => commands.getDefaultQuickPaneShortcut(),
    staleTime: Infinity, // Never refetch - this is a constant
  })
  const { data: problem } = useQuery({
    queryKey: PROBLEM_KEY,
    queryFn: () => commands.getQuickPaneShortcutProblem(),
  })

  const change = async (next: string | null) => {
    if (!preferences) return
    const old = preferences.quick_pane_shortcut
    const result = await commands.updateQuickPaneShortcut(next)
    if (result.status === 'error') {
      setRefused({ shortcut: next ?? defaultShortcut, problem: result.error })
      return
    }
    setRefused(null)
    await queryClient.invalidateQueries({ queryKey: PROBLEM_KEY })

    try {
      await savePreferences.mutateAsync({
        ...preferences,
        quick_pane_shortcut: next,
      })
    } catch {
      // Not saved: go back to the shortcut the preferences still name.
      const rollback = await commands.updateQuickPaneShortcut(old)
      if (rollback.status === 'error') {
        logger.error('Shortcut and preferences are out of sync', { old, next })
        toast.error(t('toast.error.shortcutRestoreFailed'), {
          description: t('toast.error.shortcutRestoreDescription'),
        })
      }
    }
  }

  const message = refused
    ? t(`preferences.general.shortcutRefused.${refused.problem}`, {
        shortcut: formatShortcutForDisplay(refused.shortcut),
      })
    : problem && t(`preferences.general.shortcutProblem.${problem}`)

  return (
    <div className="flex flex-col gap-2">
      <ShortcutPicker
        value={preferences?.quick_pane_shortcut ?? null}
        defaultValue={defaultShortcut}
        onChange={next => void change(next)}
        disabled={!preferences || savePreferences.isPending}
      />
      {message && (
        <p role="status" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  )
}
