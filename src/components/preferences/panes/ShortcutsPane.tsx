/** Every keyboard shortcut in one place, and changing the one that can be. */
import { useTranslation } from 'react-i18next'
import { Kbd } from '@/components/ui/kbd'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { SHORTCUTS } from '@/lib/shortcuts'
import { SettingsField, SettingsSection } from '../shared/SettingsComponents'
import { QuickPaneShortcut } from './QuickPaneShortcut'

export function ShortcutsPane() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-8">
      <SettingsSection>
        <SettingsField
          label={t('preferences.general.quickPaneShortcut')}
          description={t('preferences.general.quickPaneShortcutDescription')}
        >
          <QuickPaneShortcut />
        </SettingsField>
      </SettingsSection>
      {SHORTCUTS.map(({ titleKey, rows }) => (
        <SettingsSection key={titleKey} title={t(titleKey)}>
          <dl className="flex flex-col">
            {rows.map(({ keys, labelKey }) => (
              <div
                key={labelKey}
                className="flex items-center justify-between gap-6 py-1.5 text-sm"
              >
                <dt>{t(labelKey)}</dt>
                <dd className="flex shrink-0 gap-1.5">
                  {keys.map(key => (
                    <Kbd key={key}>{formatShortcutForDisplay(key)}</Kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </SettingsSection>
      ))}
    </div>
  )
}
