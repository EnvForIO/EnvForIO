/**
 * On a project page: how the project is doing once estimates are corrected
 * by how long work really took (on track / tight / behind / overdue / done,
 * not estimated, or "daily time not set" when there is nothing to compare
 * with). What that is based on is in the project's Details (`ProjectFacts`).
 */
import { useTranslation } from 'react-i18next'
import { useProjectHealth } from '@/api/plans'
import type { Health } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'

const COLOR: Record<Health, string> = {
  Done: 'text-muted-foreground',
  Unestimated: 'text-muted-foreground',
  NoDailyTime: 'text-muted-foreground',
  OnTrack: 'text-muted-foreground',
  Tight: 'text-soon',
  Behind: 'text-destructive',
  Overdue: 'text-destructive',
}

export function ProjectHealthBadge({ projectId }: { projectId: number }) {
  const { t } = useTranslation()
  const state = useProjectHealth().data?.find(
    h => h.projectId === projectId
  )?.health
  if (!state) return null
  return (
    <span className={cn('font-medium', COLOR[state])}>
      {t(`plans.health.${state}`)}
    </span>
  )
}
