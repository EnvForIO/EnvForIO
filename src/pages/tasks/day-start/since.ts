/** Since when the start of My Day tells what happened. Times are Unix ms. */
import type { TFunction } from 'i18next'
import { daysBetween, inText, moment } from '@/lib/day-label'

/** "Since yesterday, 18:20"; after a week only the last days count. */
export function sinceText(since: number, now: number, t: TFunction): string {
  return daysBetween(new Date(since), new Date(now)) >= 7
    ? t('tasks.start.lastWeek')
    : t('tasks.start.since', { when: inText(moment(since, now)) })
}
