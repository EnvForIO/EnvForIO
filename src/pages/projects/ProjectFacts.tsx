/**
 * What "Details" shows on a project's page: the work left, what that needs a
 * day and the day the plan aims to finish, each with its label. What the
 * numbers are based on is in their tips. A project that cannot be planned
 * says what it lacks.
 */
import { useTranslation } from 'react-i18next'
import { useProjectHealth } from '@/api/plans'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import { formatMinutes } from '@/lib/duration'
import type { Project } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { limitText } from '@/pages/plans/limit'
import { shortDate } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'

interface Fact {
  label: string
  value: string
  why?: string
}

export function ProjectFacts({ project }: { project: Project }) {
  const { t } = useTranslation()
  const today = useToday()
  const openPreferencesAt = useUIStore(state => state.openPreferencesAt)
  const health = useProjectHealth().data?.find(h => h.projectId === project.id)
  const state = health?.health
  const facts: Fact[] = []

  if (health && state !== 'Done' && state !== 'Unestimated') {
    const isTimed = health.samples > 0 // by the user's own pace
    facts.push({
      label: t('projects.facts.left'),
      value: formatMinutes(
        isTimed ? health.predictedRemaining : health.remaining
      ),
      why: isTimed
        ? t('plans.calibrated', {
            ratio: health.ratio.toFixed(1),
            count: health.samples,
          })
        : t('plans.uncalibrated'),
    })
    if (health.neededPerDay !== null) {
      const minutes = formatMinutes(health.neededPerDay)
      facts.push({
        label: t('projects.facts.needed'),
        value: health.limit
          ? t('projects.facts.perDayUntil', {
              minutes,
              date: shortDate(health.limit.date, today),
            })
          : t('projects.facts.perDay', { minutes }),
        why: health.limit ? limitText(t, health.limit, today) : undefined,
      })
    }
  } else if (project.doneEstimateMinutes > 0) {
    facts.push({
      label: t('projects.facts.done'),
      value: formatMinutes(project.doneEstimateMinutes),
    })
  }
  if (project.planDate && state !== 'Done') {
    facts.push({
      label: t('projects.facts.finish'),
      value: shortDate(project.planDate, today),
      why:
        project.bufferDays > 0
          ? t('projects.facts.early', { count: project.bufferDays })
          : undefined,
    })
  }

  return (
    <div className="flex flex-col gap-2 text-ui">
      {facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-10 gap-y-2">
          {facts.map(({ label, value, why }) => (
            <div key={label} {...tip(why)}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(state === 'Unestimated' || facts.length === 0) && (
        <p className="text-muted-foreground">{t('plans.unestimatedHint')}</p>
      )}
      {state === 'NoDailyTime' && (
        <Button
          size="sm"
          variant="link"
          className="h-auto self-start p-0"
          onClick={() => openPreferencesAt('planning')}
        >
          {t('plans.setDailyTime')}
        </Button>
      )}
    </div>
  )
}
