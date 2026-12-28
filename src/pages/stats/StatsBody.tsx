/**
 * The numbers of a period, then its trend, time by project and weekly rhythm;
 * after them, whatever the period, the completion heatmap (last 53 weeks) and
 * project progress. A period in which nothing was done says so once, instead
 * of a row of empty charts, and so does the whole page before the first task.
 */
import { useTranslation } from 'react-i18next'
import { useProjects } from '@/api/projects'
import { useDayCompletion } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { Section, Summary } from '@/components/ui/ledger'
import { ScrollArea } from '@/components/ui/scroll-area'
import { formatMinutes } from '@/lib/duration'
import type { Stats } from '@/lib/tauri-bindings'
import { heatmapGrid } from '@/pages/duo/heatmap-range'
import { useUIStore } from '@/store/ui-store'
import {
  ProjectProgress,
  Trend,
  WeeklyRhythm,
  WhereTimeWent,
} from './StatsSections'
import { YearHeatmap } from './YearHeatmap'

export function StatsBody({ stats, today }: { stats: Stats; today: string }) {
  const { t } = useTranslation()
  const year = heatmapGrid('year', today)
  const { data: days } = useDayCompletion(year.from, year.to)
  const { data: projects } = useProjects()
  const selectView = useUIStore(state => state.selectView)
  if (!days || !projects) return null // not first an empty page, then a full one

  const isQuiet = stats.done === 0 && stats.minutes === 0
  const hasYear = days.some(day => day.date <= today && day.done > 0)
  const hasProgress = projects.some(p => !p.isArchived && p.doneCount > 0)
  if (isQuiet && !hasYear && !hasProgress) {
    return (
      <EmptyState title={t('stats.none')} description={t('stats.noneHint')}>
        <Button size="sm" variant="outline" onClick={() => selectView('MyDay')}>
          {t('stats.toMyDay')}
        </Button>
      </EmptyState>
    )
  }

  const rate =
    stats.plannedDone > 0
      ? `${Math.round((stats.plannedDone / stats.planned) * 100)}%`
      : null
  const figures = [
    {
      value: String(stats.done),
      label: t('stats.sum.done', { count: stats.done }),
    },
    { value: formatMinutes(stats.minutes), label: t('stats.sum.time') },
    ...(rate ? [{ value: rate, label: t('stats.sum.rate') }] : []),
    {
      value: String(stats.activeDays),
      label: t('stats.sum.active', { count: stats.days }),
    },
  ]

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="page-col flex flex-col gap-8 pt-2 pb-10">
        {isQuiet ? (
          <EmptyState
            compact
            title={t('stats.nonePeriod')}
            description={stats.to < today ? undefined : t('stats.noneHint')}
          />
        ) : (
          <>
            <Summary items={figures} />
            <Trend stats={stats} today={today} />
            <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
              <WhereTimeWent stats={stats} />
              <WeeklyRhythm stats={stats} today={today} />
            </div>
          </>
        )}
        {hasYear && (
          <Section title={t('stats.heatmap')}>
            <YearHeatmap today={today} />
          </Section>
        )}
        <ProjectProgress />
      </div>
    </ScrollArea>
  )
}
