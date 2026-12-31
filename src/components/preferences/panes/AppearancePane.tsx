import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useThemeChoice } from '@/hooks/use-theme-choice'
import { SettingsField, SettingsSection } from '../shared/SettingsComponents'
import { usePreferences, useSavePreferences } from '@/services/preferences'
import { offered } from '@/i18n'
import { NoteTextSettings } from '../look/NoteTextSettings'
import { OwnCssSettings } from '../look/OwnCssSettings'
import { PaletteChoice } from '../look/PaletteChoice'
import { DuoStyleSettings } from './DuoStyleSettings'
import { TextSizeChoice } from './TextSizeChoice'

/** Then the system's own colours are shown (system-settings.css). */
const isContrastTheme = () => matchMedia('(forced-colors: active)').matches

export function AppearancePane() {
  const { t } = useTranslation()
  const { theme, chooseTheme } = useThemeChoice()
  const { data: preferences } = usePreferences()
  const savePreferences = useSavePreferences()

  // Every window, this one too, changes once it is saved (`i18n/start.ts`).
  const chooseLanguage = (value: string) => {
    if (!preferences) return
    const language = value === 'system' ? null : value
    savePreferences.mutate({ ...preferences, language })
  }

  const language = offered.some(({ tag }) => tag === preferences?.language)
    ? (preferences?.language ?? 'system')
    : 'system'

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection>
        <SettingsField label={t('preferences.appearance.language')}>
          <Select
            value={language}
            onValueChange={chooseLanguage}
            disabled={savePreferences.isPending}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="system">
                {t('preferences.appearance.language.system')}
              </SelectItem>
              {offered.map(({ tag, name }) => (
                <SelectItem key={tag} value={tag} lang={tag}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsField>
        <SettingsField label={t('preferences.appearance.colorTheme')}>
          <Select
            value={theme}
            onValueChange={chooseTheme}
            disabled={savePreferences.isPending}
          >
            <SelectTrigger>
              <SelectValue
                placeholder={t('preferences.appearance.selectTheme')}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="light">
                {t('preferences.appearance.theme.light')}
              </SelectItem>
              <SelectItem value="dark">
                {t('preferences.appearance.theme.dark')}
              </SelectItem>
              <SelectItem value="system">
                {t('preferences.appearance.theme.system')}
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsField>
        <SettingsField
          label={t('preferences.appearance.textSize')}
          description={t('preferences.appearance.textSizeDescription')}
        >
          <TextSizeChoice />
        </SettingsField>
      </SettingsSection>

      <SettingsSection title={t('look.colors')}>
        <p className="text-xs text-muted-foreground">
          {t(isContrastTheme() ? 'look.contrastTheme' : 'look.colorsAbout')}
        </p>
        <PaletteChoice />
      </SettingsSection>

      <section>
        <NoteTextSettings />
        <SettingsField
          label={t('selectTools.setting')}
          description={t('selectTools.settingAbout')}
        >
          <Switch
            aria-label={t('selectTools.setting')}
            checked={preferences?.select_tools ?? true}
            disabled={!preferences || savePreferences.isPending}
            onCheckedChange={select_tools =>
              preferences &&
              savePreferences.mutate({ ...preferences, select_tools })
            }
          />
        </SettingsField>
      </section>

      <DuoStyleSettings />
      <OwnCssSettings />
    </div>
  )
}
