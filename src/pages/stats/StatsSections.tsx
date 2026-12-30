/**
 * The parts of the stats page below the numbers: the trend, where time
 * went, the weekly rhythm and project progress.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjects } from '@/api/projects'
import { fullDay, monthName, parseDate, weekdayName } from '@/lib/day-label'
import { formatMinutes } from '@/lib/duration'
import type { Stats } from '@/lib/tauri-bindings'
import { Section } from '@/components/ui/ledger'
import { Segmented } from '@/components/ui/segmented'
import { BarChart } from './BarChart'
import { barTime, isToCome, weekdaysPassed } from './chart-layout'
import { ProgressBar } from '@/components/ui/progress-bar'
import { inRow } from '@/i18n/words'

/** 'YYYY-MM-DD' -> day of month, 'YYYY-MM' -> short month name. */
const bucketLabel = (key: string) =>
  key.length === 7
    ? monthName(parseDate(`${key}-01`), 'short')
    : String(Number(key.slice(8)))

const bucketName = (key: string) =>
  key.length === 7
    ? monthName(parseDate(`${key}-01`), 'long', true)
    : fullDay(parseDate(key))

type Metric = 'time' | 'done'

/**
 * Time tracked or tasks done per day (per month for a year). Opens on time
 * when any was tracked, else on tasks, so the chart shows what happened.
 */
export function Trend({ stats, today }: { stats: Stats; today?: string }) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<Metric | null>(null)
  const metric = picked ?? (stats.minutes > 0 ? 'time' : 'done')
  // A month's bars are too narrow for "1h 36m".
  const time = stats.trend.length > 14 ? barTime : formatMinutes
  return (
    <Section
      title={t('stats.trend')}
      action={
        <Segmented
          value={metric}
          options={[
            { value: 'time', label: t('stats.metric.time') },
            { value: 'done', label: t('stats.metric.done') },
          ]}
          onChange={setPicked}
          label={t('stats.metricLabel')}
        />
      }
    >
      <BarChart
        empty={t(metric === 'time' ? 'stats.emptyTime' : 'stats.emptyDone')}
        bars={stats.trend.map(b => ({
          key: b.key,
          label: bucketLabel(b.key),
          value: isToCome(b.key, today)
            ? null
            : metric === 'time'
              ? b.minutes
              : b.done,
          shown: metric === 'time' ? time(b.minutes) : String(b.done),
          highlight: today !== undefined && today.startsWith(b.key),
          tooltip: t('stats.bucketTooltip', {
            key: bucketName(b.key),
            minutes: formatMinutes(b.minutes),
            done: b.done,
          }),
        }))}
      />
    </Section>
  )
}

export function WeeklyRhythm({
  stats,
  today,
}: {
  stats: Stats
  today?: string
}) {
  const { t } = useTranslation()
  const last = isToCome(stats.to, today) ? today : stats.to
  const passed = weekdaysPassed(stats.from, last ?? stats.to)
  return (
    <Section title={t('stats.rhythm')}>
      <BarChart
        height={88}
        empty={t('stats.emptyDone')}
        bars={stats.weekdays.map((b, i) => ({
          key: b.key,
          label: weekdayName(b.key),
          value: passed[i] ? b.done : null,
          shown: String(b.done),
          tooltip: t('stats.rhythmTooltip', {
            done: b.done,
            minutes: formatMinutes(b.minutes),
          }),
        }))}
      />
    </Section>
  )
}

/** The names have the room they need, up to 60% of it. */
const ROWS =
  'grid grid-cols-[fit-content(60%)_minmax(5rem,1fr)_auto] gap-x-3 gap-y-2.5'

/** One labelled bar in ROWS: name, a thin bar, and the figure at the right. */
function Row({
  name,
  percent,
  color,
  figure,
}: {
  name: string
  percent: number
  color: string
  figure: string
}) {
  return (
    <div className="col-span-3 grid grid-cols-subgrid items-center text-ui">
      <span className="truncate">{name}</span>
      <ProgressBar value={percent} label={name} color={color} />
      <span className="text-end whitespace-nowrap text-muted-foreground tabular-nums">
        {figure}
      </span>
    </div>
  )
}

export function WhereTimeWent({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  const tracked = stats.projects.filter(p => p.minutes > 0)
  const top = Math.max(1, ...tracked.map(p => p.minutes))
  return (
    <Section title={t('stats.whereTimeWent')}>
      {tracked.length === 0 ? (
        <p className="text-ui text-muted-foreground">{t('stats.noTime')}</p>
      ) : (
        <div className={ROWS}>
          {tracked.map(p => (
            <Row
              key={p.projectId ?? 'none'}
              name={p.name ?? t('stats.noProject')}
              percent={(p.minutes / top) * 100}
              color={p.color ?? 'var(--muted-foreground)'}
              figure={inRow(
                formatMinutes(p.minutes),
                t('stats.doneCount', { count: p.done })
              )}
            />
          ))}
        </div>
      )}
    </Section>
  )
}

export function ProjectProgress() {
  const { t } = useTranslation()
  const projects = (useProjects().data ?? []).filter(p => !p.isArchived)
  if (!projects.some(p => p.doneCount > 0)) return null
  return (
    <Section
      title={t('stats.projectProgress')}
      action={
        <span className="text-xs text-muted-foreground">
          {t('stats.projectProgressBasis')}
        </span>
      }
    >
      <div className={ROWS}>
        {projects.map(p => {
          const percent =
            p.estimateMinutes > 0
              ? (p.doneEstimateMinutes / p.estimateMinutes) * 100
              : p.taskCount > 0
                ? (p.doneCount / p.taskCount) * 100
                : 0
          return (
            <Row
              key={p.id}
              name={p.name}
              percent={percent}
              color={p.color}
              figure={`${Math.round(percent)}%`}
            />
          )
        })}
      </div>
    </Section>
  )
}
