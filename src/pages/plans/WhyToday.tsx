/**
 * Behind "Why?" on My Day: the tasks that could wait, each to open, the
 * projects that are behind, yesterday's shortfall and the streak, and how full
 * the next 14 days are. What a project needs is on its own page.
 */
import { useTranslation } from 'react-i18next'
import { useCheckIns } from '@/api/plans'
import { formatMinutes } from '@/lib/duration'
import type { Leftover } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { BehindProject } from './BehindProject'
import { LoadForecast } from './LoadForecast'
import { useBehind } from './use-behind'

export function WhyToday({
  leftover,
  today,
}: {
  leftover: Leftover | null
  today: string
}) {
  const { t } = useTranslation()
  const { data: checkIns } = useCheckIns()
  const behind = useBehind()
  const shortfall = checkIns?.shortfall ?? 0
  const streak = checkIns?.streak ?? 0
  const days = [
    shortfall > 0 &&
      t('plans.shortfall', { minutes: formatMinutes(shortfall) }),
    streak > 0 && t('plans.streak', { count: streak }),
  ].filter(Boolean)
  const selectTask = useUIStore(state => state.selectTask)
  return (
    <div className="mt-1 mb-3 flex flex-col gap-3 text-ui">
      {leftover && (
        <div>
          <h3 className="text-xs text-muted-foreground">
            {t('plans.canWait', { minutes: formatMinutes(leftover.minutes) })}
          </h3>
          {leftover.titles.map((title, i) => (
            <button
              key={i}
              type="button"
              onClick={() => selectTask(leftover.tops[i] ?? null)}
              className="block max-w-full truncate rounded-sm text-start hover:underline"
            >
              {title}
            </button>
          ))}
        </div>
      )}
      {behind.length > 0 && (
        <div>
          {behind.map(({ project, its }) => (
            <BehindProject
              key={project.id}
              project={project}
              its={its}
              today={today}
            />
          ))}
        </div>
      )}
      {days.length > 0 && (
        <p className="text-xs text-muted-foreground">{days.join(' ')}</p>
      )}
      <div>
        <h3 className="mb-1 text-xs text-muted-foreground">
          {t('plans.next14Days')}
        </h3>
        <LoadForecast />
      </div>
    </div>
  )
}
