/**
 * "Open EnvForIO on": which sidebar page the main window starts with. Read
 * once at startup, by `openStartPage` in `lib/sidebar-pages.ts`.
 */
import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SIDEBAR_PAGES, START_PAGES } from '@/lib/sidebar-pages'
import type { StartPage } from '@/lib/tauri-bindings'
import { usePreferences, useSavePreferences } from '@/services/preferences'

export function StartPageSelect() {
  const { t } = useTranslation()
  const { data: preferences } = usePreferences()
  const savePreferences = useSavePreferences()

  return (
    <Select
      value={preferences?.start_page ?? 'myDay'}
      onValueChange={value => {
        if (preferences)
          savePreferences.mutate({
            ...preferences,
            start_page: value as StartPage,
          })
      }}
      disabled={!preferences || savePreferences.isPending}
    >
      <SelectTrigger aria-label={t('preferences.general.startPage')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {START_PAGES.map(id => (
          <SelectItem key={id} value={id}>
            {t(SIDEBAR_PAGES[id].labelKey)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
