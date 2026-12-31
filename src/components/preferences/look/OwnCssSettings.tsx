/**
 * Settings, Appearance, "Your own CSS": the switch, what is wrong with the
 * file, and where it is. The user's CSS is aside while this dialog is open
 * (`lib/own-css/sheet.ts`), so the switch is always there.
 */
import { useTranslation } from 'react-i18next'
import { FolderOpenIcon } from 'lucide-react'
import { saidText } from '@/api/error-text'
import { openCssFolder, useOwnCss, useTurnOwnCss } from '@/api/own-css'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { gap } from '@/i18n/words'
import { useIsWindows } from '@/hooks/use-platform'
import { clock } from '@/lib/day-label'
import type { OwnCss } from '@/lib/tauri-bindings'
import { SettingsField, SettingsSection } from '../shared/SettingsComponents'

function State({ css, onLeave }: { css: OwnCss; onLeave: () => void }) {
  const { t } = useTranslation()
  const { trouble, readAt, leftOut } = css
  if (trouble) {
    const isWithout = trouble.key === 'look.css.without'
    return (
      <Banner
        status={isWithout ? 'info' : 'warning'}
        className="mb-2"
        action={
          <Button size="sm" variant="ghost" className="-my-1" onClick={onLeave}>
            {t('look.css.keepOff')}
          </Button>
        }
      >
        <p>
          {!isWithout && (
            <span className="font-medium">
              {t('look.css.off')}
              {gap()}
            </span>
          )}
          {saidText(trouble)}
        </p>
        {!isWithout && <p className="text-xs">{t('look.css.again')}</p>}
      </Banner>
    )
  }
  if (!css.isOn || readAt === null) return null
  return (
    <div role="status" className="pb-2 text-xs">
      <p className="text-finished">
        {t('look.css.loaded', { time: clock(readAt) })}
      </p>
      {leftOut !== null && (
        <p className="text-muted-foreground">
          {t('look.css.leftOut', { line: leftOut })}
        </p>
      )}
    </div>
  )
}

export function OwnCssSettings() {
  const { t } = useTranslation()
  const css = useOwnCss()
  const { mutate: turn, isPending } = useTurnOwnCss()
  const canHoldShift = useIsWindows()
  return (
    <SettingsSection title={t('look.css')}>
      <SettingsField
        label={t('look.css.use')}
        description={t('look.css.about')}
      >
        <Switch
          aria-label={t('look.css.use')}
          checked={css?.isOn ?? false}
          disabled={!css || isPending}
          onCheckedChange={isOn => turn(isOn)}
        />
      </SettingsField>
      {css && <State css={css} onLeave={() => turn(false)} />}
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-2.5">
        <div className="min-w-56 flex-1">
          <p className="text-ui">{t('look.css.file')}</p>
          <p className="text-xs break-all text-muted-foreground select-text">
            {css?.folder}
          </p>
        </div>
        <Button variant="secondary" onClick={() => void openCssFolder()}>
          <FolderOpenIcon />
          {t('look.css.open')}
        </Button>
      </div>
      <p className="max-w-[28rem] pt-1.5 text-xs text-muted-foreground">
        {t(canHoldShift ? 'look.css.back' : 'look.css.backNoShift')}
      </p>
    </SettingsSection>
  )
}
