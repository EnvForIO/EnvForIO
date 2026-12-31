/**
 * The language of the interface, the first thing in Settings: whoever does
 * not read the one that is shown finds the way out here. So each language is
 * under its own name, and the word "Language" stands beside the translated
 * one. Until one is chosen it is the system's.
 */
import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { offered } from '@/i18n'
import { usePreferences, useSavePreferences } from '@/services/preferences'
import { SettingsField } from '../shared/SettingsComponents'

const SYSTEM = 'system'
const ENGLISH = 'Language'

export function LanguageChoice() {
  const { t } = useTranslation()
  const { data: preferences } = usePreferences()
  const save = useSavePreferences()
  const chosen = preferences?.language
  const isOffered = offered.some(({ tag }) => tag === chosen)
  const here = t('preferences.appearance.language')
  const label = here === ENGLISH ? here : `${here} / ${ENGLISH}`

  // Every window, this one too, changes once it is saved (`i18n/start.ts`).
  const choose = (value: string) =>
    preferences &&
    save.mutate({
      ...preferences,
      language: value === SYSTEM ? null : value,
    })

  return (
    <SettingsField label={label}>
      <Select
        value={isOffered && chosen ? chosen : SYSTEM}
        onValueChange={choose}
        disabled={save.isPending}
      >
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SYSTEM}>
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
  )
}
