/** What shade, size and rings mean, and where the data comes from. */
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import type { Years } from './model'
import { OwnMark } from './OwnMark'

export function MapLegend({
  years,
  hasOwned,
}: {
  years: Years | null
  hasOwned: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="absolute start-8 bottom-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-background/85 pe-12 text-xs text-muted-foreground">
      {years && (
        <span className="flex items-center gap-1.5 tabular-nums">
          {years.from}
          <span
            className="h-2 w-16 rounded-full"
            style={{
              background:
                'linear-gradient(in oklab to right, var(--map-old), var(--map-new))',
            }}
          />
          {years.to}
        </span>
      )}
      <span>{t('paperMap.legend.size')}</span>
      {hasOwned && (
        <>
          <span className="flex items-center gap-1.5">
            <OwnMark ownership="library" />
            {t('paperMap.own.library')}
          </span>
          <span className="flex items-center gap-1.5">
            <OwnMark ownership="notes" />
            {t('paperMap.own.notes')}
          </span>
        </>
      )}
      <button
        type="button"
        className="hover:text-foreground hover:underline"
        onClick={() => void openUrl('https://openalex.org')}
      >
        {t('paperMap.source')}
      </button>
    </div>
  )
}
