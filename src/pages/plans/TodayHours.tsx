/**
 * How long today is, the one place that says it, over the tasks of My Day:
 * "4h 35m of 6h". When that is too much, it says by how much and offers
 * to move what can wait, "Move 2 tasks (5h) to tomorrow"; nothing moves
 * without the click, and Undo brings it back. When that is not enough it says
 * what stays, and when nothing can wait, why. Which tasks these are, and
 * the days to come, is behind "Why?" (`WhyToday`).
 */
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useScheduleTasks } from '@/api/calendar'
import { errorText } from '@/api/error-text'
import { useCheckIns, useTodayLine } from '@/api/plans'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { formatMinutes } from '@/lib/duration'
import type { Leftover } from '@/lib/tauri-bindings'
import { notice } from '@/lib/notice'
import { dateInText } from '@/pages/tasks/dates'
import { useBehind } from './use-behind'
import { WhyToday } from './WhyToday'
import { tip } from '@/lib/tip'
import { gap } from '@/i18n/words'

export function TodayHours() {
  const { t } = useTranslation()
  const { data: line } = useTodayLine()
  const { data: checkIns } = useCheckIns()
  const behind = useBehind()
  const [why, setWhy] = useState(false)
  if (!line) return null

  const { hours, capacity } = line
  const hasReasons =
    line.projects.length > 0 ||
    hours.leftover !== null ||
    behind.length > 0 ||
    !!checkIns?.streak ||
    !!checkIns?.shortfall
  if (hours.minutes === 0 && !hasReasons && line.meetings === 0) return null
  const Arrow = why ? ChevronDownIcon : ChevronRightIcon

  return (
    <section className="mb-1 flex flex-col gap-1">
      <div className="flex items-baseline gap-3 text-ui">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 className="font-semibold">{t('tasks.today')}</h2>
          {hours.minutes > 0 && (
            <span className="tabular-nums" {...tip(t('plans.hoursHint'))}>
              {capacity === null
                ? formatMinutes(hours.minutes)
                : t('plans.hoursOf', {
                    minutes: formatMinutes(hours.minutes),
                    capacity: formatMinutes(capacity),
                  })}
            </span>
          )}
          {line.meetings > 0 && (
            <span
              className="text-xs text-muted-foreground tabular-nums"
              {...tip(t('plans.meetingsHint'))}
            >
              {t('plans.meetings', { minutes: formatMinutes(line.meetings) })}
            </span>
          )}
          {hours.doneMinutes > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {t('plans.done', { minutes: formatMinutes(hours.doneMinutes) })}
            </span>
          )}
          {hours.tooMuch > 0 && (
            <p className="text-xs text-muted-foreground">
              <span className="text-destructive">
                {t('plans.tooMuch', { minutes: formatMinutes(hours.tooMuch) })}
              </span>
              {gap()}
              {hours.leftover ? (
                <Trans
                  i18nKey={
                    hours.leftover.still > 0
                      ? 'plans.moveRestShort'
                      : 'plans.moveRest'
                  }
                  count={hours.leftover.titles.length}
                  values={{
                    minutes: formatMinutes(hours.leftover.minutes),
                    day: dateInText(hours.leftover.date, line.date),
                    still: formatMinutes(hours.leftover.still),
                  }}
                  components={{
                    move: (
                      <MoveRest leftover={hours.leftover} today={line.date} />
                    ),
                  }}
                />
              ) : (
                t(`plans.stays.${hours.stays}`, {
                  day: dateInText(hours.nextDay, line.date),
                })
              )}
            </p>
          )}
        </div>
        {hasReasons && (
          <button
            type="button"
            aria-expanded={why}
            onClick={() => setWhy(!why)}
            className="ms-auto flex shrink-0 items-center gap-1 rounded-sm text-xs text-primary hover:underline"
          >
            <Arrow className="size-3" />
            {t('plans.why')}
          </button>
        )}
      </div>
      {why && <WhyToday leftover={hours.leftover} today={line.date} />}
    </section>
  )
}

/** The part of the sentence that does it. */
function MoveRest({
  leftover,
  today,
  children,
}: {
  leftover: Leftover
  today: string
  children?: React.ReactNode // the words, from the translation
}) {
  const { t } = useTranslation()
  const scheduleTasks = useScheduleTasks()
  const undo = useUndoAndTell()
  const { ids, titles, date } = leftover
  const count = titles.length
  const day = dateInText(date, today)

  const move = () =>
    void scheduleTasks.mutateAsync({ ids, date }).then(
      change =>
        notice(t('plans.movedRest', { count, day }), {
          action:
            change === null
              ? undefined
              : {
                  label: t('undo.undo'),
                  onClick: () => undo(change),
                },
        }),
      error => toast.error(errorText(error))
    )

  return (
    <button
      type="button"
      {...tip(titles.join('\n'))}
      disabled={scheduleTasks.isPending}
      onClick={move}
      className="rounded-sm text-start text-primary hover:underline"
    >
      {children}
    </button>
  )
}
