/** Preferences > Appearance > Text size, for every window of the app. */
import { useTranslation } from 'react-i18next'
import { Segmented } from '@/components/ui/segmented'
import type { TextSize } from '@/lib/tauri-bindings'
import { usePreferences, useSavePreferences } from '@/services/preferences'

const SIZES: TextSize[] = ['small', 'default', 'large']

export function TextSizeChoice() {
  const { t } = useTranslation()
  const { data: preferences } = usePreferences()
  const savePreferences = useSavePreferences()
  return (
    <Segmented
      value={preferences?.text_size ?? 'default'}
      options={SIZES.map(size => ({
        value: size,
        label: t(`preferences.appearance.textSize.${size}`),
      }))}
      onChange={size =>
        preferences &&
        savePreferences.mutate({ ...preferences, text_size: size })
      }
      label={t('preferences.appearance.textSize')}
    />
  )
}
