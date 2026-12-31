/**
 * Minutes as "45m", "2h", "1h 30m", "1小时30分钟". What this writes can be
 * typed too: `lib/read-minutes.ts` and `domain/duration.rs` read it.
 */
import i18n from '@/i18n/config'

/** English keeps both units, so that a column stays in line: "3h 05m", "2d 0h".
 *  Elsewhere a zero reads as a mistake: "3小时", "2天". */
const isEnglish = () => i18n.language.startsWith('en')

/** One unit, for a narrow bar of a chart: "45m", "2h", "12时". */
export const barTime = (minutes: number): string =>
  minutes < 60
    ? i18n.t('duration.bar.minutes', { m: minutes })
    : i18n.t('duration.bar.hours', { h: Math.round(minutes / 60) })

/** How long something takes or has run, in two units at most: "45s", "12m",
 *  "3h 05m", "2d 4h". */
export function duration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (d > 0)
    return h % 24 === 0 && !isEnglish()
      ? i18n.t('duration.wholeDays', { d })
      : i18n.t('duration.days', { d, h: h % 24 })
  if (h > 0)
    return isEnglish()
      ? i18n.t('duration.both', { h, m: String(m % 60).padStart(2, '0') })
      : formatMinutes(m)
  if (m > 0) return i18n.t('duration.minutes', { m })
  return i18n.t('duration.seconds', { s: seconds })
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return i18n.t('duration.minutes', { m })
  return m === 0
    ? i18n.t('duration.hours', { h })
    : i18n.t('duration.both', { h, m })
}
