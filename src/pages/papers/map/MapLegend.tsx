/** What colour, size and rings mean, and where the data comes from. */
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import { OwnMark } from './OwnMark'
import { YEAR_RAMP, type Years } from './shade'

export function MapLegend({
  years,
  hasOwned,
}: {
  years: Years | null
  hasOwned: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="pointer-events-none absolute start-6 bottom-3 flex max-w-[50%] rounded-md bg-background/75 px-2 py-1 flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      {years && (
        <span className="flex items-center gap-1.5 tabular-nums">
          {years.from}
          <span
            className="h-1.5 w-14 rounded-full"
            style={{ background: YEAR_RAMP }}
          />
          {years.to}
        </span>
      )}
      <span>{t('paperMap.legend.size')}</span>
      {hasOwned && (
        <span className="flex items-center gap-1.5">
          <OwnMark ownership="library" />
          {t('paperMap.own.library')}
        </span>
      )}
      {hasOwned && (
        <span className="flex items-center gap-1.5">
          <OwnMark ownership="notes" />
          {t('paperMap.own.notes')}
        </span>
      )}
      <button
        type="button"
        className="pointer-events-auto hover:text-foreground hover:underline"
        onClick={() => void openUrl('https://openalex.org')}
      >
        {t('paperMap.source')}
      </button>
    </div>
  )
}
