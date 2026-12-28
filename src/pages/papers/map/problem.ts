/** What to tell the user when a map could not be read, and when to try again. */
import type { TFunction } from 'i18next'
import type { AppError } from '@/lib/tauri-bindings'

/** "14:05", with the day when it is not today. */
function clock(ms: number): string {
  const at = new Date(ms)
  const time = at.toLocaleTimeString('en', { timeStyle: 'short' })
  if (at.toDateString() === new Date().toDateString()) return time
  const day = at.toLocaleDateString('en', { month: 'short', day: 'numeric' })
  return `${day}, ${time}`
}

export function problemText(
  error: AppError,
  t: TFunction
): { title: string; text: string } {
  if (error.type === 'Limited')
    return {
      title: t('paperMap.limited.title'),
      text: t('paperMap.limited.text', { time: clock(error.retry_at) }),
    }
  if (error.type === 'Network')
    return {
      title: t('paperMap.offline.title'),
      text: t('paperMap.offline.text'),
    }
  return {
    title: t('paperMap.failed.title'),
    text: t('paperMap.failed.text'),
  }
}
