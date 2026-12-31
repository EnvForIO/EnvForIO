/**
 * Font, size, line height and line width of the text of notes: the same
 * controls in Settings and over a note.
 */
import { useTranslation } from 'react-i18next'
import { MinusIcon, PlusIcon } from 'lucide-react'
import { SettingsField } from '@/components/preferences/shared/SettingsComponents'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useLook } from '@/hooks/use-look'
import { CHARACTERS, familyOf, fontsHere, NORMAL, SIZES } from '@/lib/note-text'
import type { NoteLine, NoteWidth } from '@/lib/tauri-bindings'

const APP = 'app' // no font has this name
const LINES: NoteLine[] = ['close', 'normal', 'open']
const WIDTHS: NoteWidth[] = ['narrow', 'normal', 'wide', 'full']

export function NoteTextFields() {
  const { t } = useTranslation()
  const { noteText, changeNoteText, stepNoteSize } = useLook()
  const { font, size, line, width } = noteText
  const here = fontsHere()
  // Chosen on another computer, or taken away since.
  const missing = font !== null && !here.includes(font) ? font : null
  const characters = CHARACTERS[width]
  return (
    <>
      <SettingsField label={t('look.font')}>
        <Select
          value={font ?? APP}
          onValueChange={name =>
            changeNoteText({ font: name === APP ? null : name })
          }
        >
          <SelectTrigger aria-label={t('look.font')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={APP}>{t('look.fontApp')}</SelectItem>
            {here.map(name => (
              <SelectItem key={name} value={name}>
                <span style={{ fontFamily: familyOf(name) }}>{name}</span>
              </SelectItem>
            ))}
            {missing && (
              <SelectItem value={missing}>
                {t('look.fontMissing', { font: missing })}
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </SettingsField>
      <SettingsField label={t('look.size')}>
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('look.smaller')}
            aria-disabled={size <= SIZES.least}
            className="aria-disabled:opacity-50"
            onClick={() => stepNoteSize(-1)}
          >
            <MinusIcon />
          </Button>
          <output
            aria-live="polite"
            className="min-w-12 text-center text-ui tabular-nums"
          >
            {t('look.sizeValue', { size })}
          </output>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('look.larger')}
            aria-disabled={size >= SIZES.most}
            className="aria-disabled:opacity-50"
            onClick={() => stepNoteSize(1)}
          >
            <PlusIcon />
          </Button>
        </div>
      </SettingsField>
      <SettingsField label={t('look.line')}>
        <Segmented
          label={t('look.line')}
          value={line}
          options={LINES.map(value => ({
            value,
            label: t(`look.line.${value}`),
          }))}
          onChange={value => changeNoteText({ line: value })}
        />
      </SettingsField>
      <SettingsField
        label={t('look.width')}
        description={
          characters === null
            ? t('look.widthFull')
            : t('look.widthAbout', { count: characters })
        }
      >
        <Segmented
          label={t('look.width')}
          value={width}
          options={WIDTHS.map(value => ({
            value,
            label: t(`look.width.${value}`),
          }))}
          onChange={value => changeNoteText({ width: value })}
        />
      </SettingsField>
    </>
  )
}

/** Only there when something is not as it was at first. */
export function BackToNormal() {
  const { t } = useTranslation()
  const { noteText, changeNoteText } = useLook()
  const isNormal =
    noteText.font === NORMAL.font &&
    noteText.size === NORMAL.size &&
    noteText.line === NORMAL.line &&
    noteText.width === NORMAL.width
  if (isNormal) return null
  return (
    <Button
      size="sm"
      variant="ghost"
      className="-my-1 ms-auto -me-3"
      onClick={() => changeNoteText(NORMAL)}
    >
      {t('look.back')}
    </Button>
  )
}
