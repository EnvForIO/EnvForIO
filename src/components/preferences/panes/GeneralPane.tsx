import { useTranslation } from 'react-i18next'
import { BugIcon, FolderOpenIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openLogFolder, reportProblem } from '@/lib/feedback'
import { SettingsField, SettingsSection } from '../shared/SettingsComponents'
import { LanguageChoice } from './LanguageChoice'
import { LaunchAtLogin } from './LaunchAtLogin'
import { StartPageSelect } from './StartPageSelect'
import { UpdateSettings } from './UpdateSettings'

export function GeneralPane() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection>
        <LanguageChoice />
      </SettingsSection>

      <SettingsSection title={t('preferences.general.startup')}>
        <SettingsField label={t('preferences.general.startPage')}>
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
        <UpdateSettings />
        <SettingsField
          label={t('feedback.title')}
          description={t('feedback.reportProblemDescription')}
        >
          <Button variant="outline" onClick={() => void reportProblem()}>
            <BugIcon />
            {t('feedback.reportProblem')}
          </Button>
        </SettingsField>
        <SettingsField
          label={t('feedback.logFile')}
          description={t('feedback.logFileDescription')}
        >
          <Button variant="outline" onClick={() => void openLogFolder()}>
            <FolderOpenIcon />
            {t('feedback.openLogFolder')}
          </Button>
        </SettingsField>
      </SettingsSection>
    </div>
  )
}
