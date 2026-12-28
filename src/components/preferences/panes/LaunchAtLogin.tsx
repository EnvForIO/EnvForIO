/**
 * "Launch at login" switch. The OS keeps the setting (the Run registry key on
 * Windows), so it is read from and written to the autostart plugin directly,
 * not stored in EnvForIO's preferences file.
 */
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { logger } from '@/lib/logger'

const KEY = ['autostart'] as const

export function LaunchAtLogin() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: on = false, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: isEnabled,
  })
  const toggle = useMutation({
    mutationFn: (next: boolean) => (next ? enable() : disable()),
    onError: error => {
      logger.error('Failed to change launch at login', { error })
      toast.error(t('preferences.general.launchAtLoginFailed'))
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })

  return (
    <Switch
      aria-label={t('preferences.general.launchAtLogin')}
      checked={on}
      disabled={isLoading || toggle.isPending}
      onCheckedChange={next => toggle.mutate(next)}
    />
  )
}
