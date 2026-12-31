/**
 * On a conference project's page: the round it is for, a countdown to the
 * paper deadline, the abstract and paper deadlines in local time (the
 * conference's own zone on hover), the website, and a notice when ccfddl
 * now gives a different deadline. It offers the new date and never changes
 * the project by itself. That notice shows also while the rest is folded.
 */
import { useTranslation } from 'react-i18next'
import { ExternalLinkIcon } from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useToday } from '@/api/tasks'
import { useProjectRound } from '@/api/projects'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { useNow } from '@/hooks/useNow'
import type { Project } from '@/lib/tauri-bindings'
import {
  URGENCY_COLOR,
  countdown,
  urgency,
  when,
} from '@/pages/conferences/deadline'
import { dateInText } from '@/pages/tasks/dates'
import { NewDeadline } from './NewDeadline'
import { localDay } from './phases'
import { tip } from '@/lib/tip'

export function RoundBanner({
  project,
  folded,
}: {
  project: Project
  folded: boolean
}) {
  const { t } = useTranslation()
  const now = useNow()
  const today = useToday()
  const { data: round } = useProjectRound(project.id)
  const stage = round?.edition.stages[round.stage]
  if (!round || !stage) return null

  const paperAt = stage.deadlineAt
  const moved =
    paperAt !== null && localDay(paperAt) !== project.deadline
      ? localDay(paperAt)
      : null
  if (folded && !moved) return null
  return (
    <div className="flex flex-col gap-2 text-ui">
      {!folded && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">
            {round.title} {round.edition.year}
            {stage.comment && (
              <span className="font-normal text-muted-foreground">
                {' '}
                {stage.comment}
              </span>
            )}
          </span>
          {paperAt !== null && paperAt > now && (
            <span
              className="font-semibold tabular-nums"
              style={{ color: URGENCY_COLOR[urgency(paperAt - now)] }}
            >
              {t('conferences.left', { time: countdown(paperAt - now) })}
            </span>
          )}
          <dl
            className="ms-auto flex gap-x-3 text-xs tabular-nums text-muted-foreground"
            {...tip(
              t('conferences.localTime', { zone: round.edition.timezone })
            )}
          >
            {stage.abstractAt !== null && (
              <div className="flex gap-1">
                <dt>{t('conferences.abstract')}</dt>
                <dd className="text-foreground">
                  {when(stage.abstractAt, now)}
                </dd>
              </div>
            )}
            {paperAt !== null && (
              <div className="flex gap-1">
                <dt>{t('conferences.paper')}</dt>
                <dd className="text-foreground">{when(paperAt, now)}</dd>
              </div>
            )}
          </dl>
          {round.edition.link && (
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              title={t('conferences.website')}
              aria-label={t('conferences.website')}
              onClick={() => void openUrl(round.edition.link)}
            >
              <ExternalLinkIcon className="size-3.5" />
            </Button>
          )}
        </div>
      )}
      {moved && (
        <Banner
          status="warning"
          className="max-w-160"
          action={
            <NewDeadline project={project} deadline={moved}>
              {(use, isPending) => (
                <Button
                  size="sm"
                  variant="outline"
                  className="-my-1.5 -me-1.5"
                  loading={isPending}
                  onClick={use}
                >
                  {t('projects.roundUseIt')}
                </Button>
              )}
            </NewDeadline>
          }
        >
          {t('projects.roundMoved', { date: dateInText(moved, today) })}
        </Banner>
      )}
    </div>
  )
}
