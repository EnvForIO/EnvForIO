/**
 * Statistics: pick week / month / year and step back through earlier ones.
 * What there is to see of it is in `StatsBody`.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useStats } from '@/api/stats'
import { useToday } from '@/api/tasks'
import { draftWeekNote } from '@/api/week-note'
import { Button } from '@/components/ui/button'
import { tip } from '@/lib/tip'
import { dayRange } from '@/lib/day-label'
import type { Period } from '@/lib/tauri-bindings'
import { fullDate, parseDate } from '@/pages/tasks/dates'
import { YearReview } from '@/pages/review/YearReview'
import { Segmented } from '@/components/ui/segmented'
import { StatsBody } from './StatsBody'

const PERIODS: Period[] = ['Week', 'Month', 'Year']

export function StatsPage() {
  const { t } = useTranslation()
  const today = useToday()
  const [period, setPeriod] = useState<Period>('Week')
  const [offset, setOffset] = useState(0)
  const [reviewing, setReviewing] = useState(false)
  const { data: stats, isLoading, error } = useStats(period, offset)

  return (
    <div className="flex h-full flex-col pt-(--page-top)">
      <header className="page-col page-head">
        <h1 className="flex-1 type-page">{t('stats.title')}</h1>
        {period === 'Week' && (
          <Button
            size="sm"
            variant="ghost"
            {...tip(t('stats.weekNoteHint'))}
            onClick={() => void draftWeekNote(offset)}
          >
            {t('stats.weekNote')}
          </Button>
        )}
        {period === 'Year' && (
          <Button size="sm" variant="ghost" onClick={() => setReviewing(true)}>
            {t('review.open')}
          </Button>
        )}
        <Segmented
          value={period}
          options={PERIODS.map(p => ({
            value: p,
            label: t(`stats.period.${p}`),
          }))}
          onChange={p => (setPeriod(p), setOffset(0))}
          label={t('stats.periodLabel')}
        />
      </header>
      <div className="page-col">
        <div className="-ms-2 flex items-center gap-1 text-ui">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setOffset(offset - 1)}
            aria-label={t('calendar.previous')}
            title={t('calendar.previous')}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          {stats ? (
            <span
              {...tip(
                t('date.range', {
                  from: fullDate(stats.from),
                  to: fullDate(stats.to),
                })
              )}
              className="min-w-44 text-center font-medium tabular-nums"
            >
              {dayRange(
                parseDate(stats.from),
                parseDate(stats.to),
                today ? parseDate(today) : new Date()
              )}
            </span>
          ) : (
            <span className="min-w-44" />
          )}
          <Button
            variant="ghost"
            size="icon"
            disabled={offset >= 0}
            onClick={() => setOffset(offset + 1)}
            aria-label={t('calendar.next')}
            title={t('calendar.next')}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>

      {isLoading && (
        <p className="page-col text-ui text-muted-foreground">
          {t('stats.loading')}
        </p>
      )}
      {error && (
        <p className="page-col text-ui text-destructive">
          {t('stats.loadFailed')}
        </p>
      )}
      {stats && today && <StatsBody stats={stats} today={today} />}
      {reviewing && (
        <YearReview
          offset={offset}
          open={reviewing}
          onOpenChange={setReviewing}
        />
      )}
    </div>
  )
}
