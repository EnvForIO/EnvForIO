import { useTranslation } from 'react-i18next'
import { BugIcon, FolderOpenIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openLogFolder, reportProblem } from '@/lib/feedback'
import { SettingsField, SettingsSection } from '../shared/SettingsComponents'
import { LaunchAtLogin } from './LaunchAtLogin'
import { QuickPaneShortcut } from './QuickPaneShortcut'
import { StartPageSelect } from './StartPageSelect'
import { UpdateSettings } from './UpdateSettings'

export function GeneralPane() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-7">
      <SettingsSection title={t('preferences.general.keyboardShortcuts')}>
        <SettingsField
          label={t('preferences.general.quickPaneShortcut')}
          description={t('preferences.general.quickPaneShortcutDescription')}
        >
          <QuickPaneShortcut />
        </SettingsField>
      </SettingsSection>

      <SettingsSection title={t('preferences.general.startup')}>
        <SettingsField
          label={t('preferences.general.startPage')}
          description={t('preferences.general.startPageDescription')}
        >
          <StartPageSelect />
        </SettingsField>
        <SettingsField
          label={t('preferences.general.launchAtLogin')}
          description={t('preferences.general.launchAtLoginDescription')}
        >
          <LaunchAtLogin />
        </SettingsField>
      </SettingsSection>

      <SettingsSection title={t('preferences.general.help')}>
        <SettingsField
          label={t('updates.title')}
          description={t('updates.description')}
        >
          <UpdateSettings />
        </SettingsField>
        <SettingsField
          label={t('feedback.title')}
          description={t('feedback.reportProblemDescription')}
        >
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void reportProblem()}>
              <BugIcon />
              {t('feedback.reportProblem')}
            </Button>
            <Button variant="ghost" onClick={() => void openLogFolder()}>
              <FolderOpenIcon />
              {t('feedback.openLogFolder')}
            </Button>
          </div>
        </SettingsField>
      </SettingsSection>
    </div>
  )
}
