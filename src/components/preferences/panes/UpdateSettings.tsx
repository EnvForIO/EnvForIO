/**
 * Updates, in Settings → General → Help: check now, and an opt-in check at
 * start-up. Both only tell the user about a newer release; nothing is
 * downloaded or installed (see `lib/updates.ts`).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DownloadIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { usePreferences, useSavePreferences } from '@/services/preferences'
import { checkForUpdates } from '@/lib/updates'
import { SettingsField } from '../shared/SettingsComponents'

export function UpdateSettings() {
  const { t } = useTranslation()
  const { data: preferences } = usePreferences()
  const savePreferences = useSavePreferences()
  const [checking, setChecking] = useState(false)

  const checkNow = async () => {
    setChecking(true)
    try {
      await checkForUpdates()
    } finally {
      setChecking(false)
    }
  }

  return (
    <>
      <SettingsField
        label={t('updates.title')}
        description={t('updates.description')}
      >
        <Button
          variant="outline"
          disabled={checking}
          onClick={() => void checkNow()}
        >
          <DownloadIcon />
          {checking ? t('updates.checking') : t('updates.checkNow')}
        </Button>
      </SettingsField>
      <SettingsField label={t('updates.atStartup')}>
        <Switch
          aria-label={t('updates.atStartup')}
          checked={preferences?.check_for_updates ?? false}
          disabled={!preferences || savePreferences.isPending}
          onCheckedChange={next => {
            if (preferences)
              savePreferences.mutate({
                ...preferences,
                check_for_updates: next,
              })
          }}
        />
      </SettingsField>
    </>
  )
}
