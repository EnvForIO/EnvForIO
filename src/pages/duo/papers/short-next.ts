/**
 * What is next of a paper in a word or two, for the small card: "Thu 19:59",
 * "Finish Wed", "Copyright form Sat", "128 days", "Jan 22". Which date that
 * is, and when it is soon or late, is decided in `submissions/words.ts`.
 *
 * The desktop is seen by others, so it never says what a venue decided: of
 * what the venue asks for only the day is said, not its name.
 */
import type { TFunction } from 'i18next'
import { clock, daysBetween, formatDate, parseDate } from '@/lib/day-label'
import type { Submission } from '@/lib/tauri-bindings'
import {
  dayInText,
  daysWaiting,
  isQuiet,
  nextDate,
  nextText,
  venueDay,
  type Next,
} from '@/pages/submissions/words'

const LAST = '23:59' // the end of a day needs no hour

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export interface ShortNext extends Next {
  /** Of a date the user added: it may be cut off, the day may not. */
  name?: string
}

export function shortNext(
  s: Submission,
  today: string,
  t: TFunction,
  now = Date.now()
): ShortNext | null {
  const next = nextDate(s, now)
  const urgency = nextText(s, today, t, now)?.urgency ?? null
  if (next === null) {
    const day = s.outcome === null ? venueDay(s, today) : null
    if (day !== null) return { text: upper(dayInText(day, today)), urgency }
    return waiting(s, today, t)
  }
  const { own } = next
  const dueAt = own ? own.dueAt : s.dueAt
  if (!own && dueAt === null) return { text: t('duo.papers.setDate'), urgency }

  const day = own?.day ?? formatDate(new Date(dueAt ?? 0))
  const finishOn = (own ? own.finishOn : s.finishOn) ?? day
  const away = daysBetween(parseDate(today), parseDate(day))
  if (urgency === 'late')
    return {
      text:
        away < 0
          ? t('duo.papers.daysLate', { count: -away })
          : t('duo.papers.late'),
      urgency,
    }
  // At night: the day before is when to be done.
  const isAtNight = finishOn !== day && finishOn >= today
  const label = dayInText(isAtNight ? finishOn : day, today)
  const hour = dueAt !== null && away < 7 && !isAtNight ? clock(dueAt) : LAST
  const when = hour === LAST ? label : `${label} ${hour}`
  // A name of the user's own is no news of the venue.
  if (own?.kind === 'Other') return { name: own.name, text: when, urgency }
  return {
    text: isAtNight ? t('duo.papers.finish', { day: label }) : upper(when),
    urgency,
  }
}

/** The same as a sentence, for the tip. It keeps to what the row may say. */
export function nextInTip(
  s: Submission,
  today: string,
  t: TFunction,
  now = Date.now()
): string | null {
  const next = shortNext(s, today, t, now)
  if (next === null) return null
  if (next.name) return `${next.name} ${next.text}`
  const date = nextDate(s, now)
  if (date === null)
    return venueDay(s, today) === null
      ? t('duo.papers.waiting', { count: daysWaiting(s, today) })
      : t('duo.papers.venueDay', { day: next.text })
  const dueAt = date.own ? date.own.dueAt : s.dueAt
  const day = date.own?.day ?? (dueAt && formatDate(new Date(dueAt)))
  if (!day) return next.text
  const when = dayInText(day, today)
  return t('duo.papers.due', {
    when: dueAt ? `${when} ${clock(dueAt)}` : when,
  })
}

/** How long the venue has had it; nothing once it has decided. */
function waiting(s: Submission, today: string, t: TFunction): Next | null {
  const count = daysWaiting(s, today)
  if (s.outcome !== null || count === 0) return null
  return {
    text: t('duo.papers.days', { count }),
    urgency: isQuiet(s, today) ? 'soon' : null,
  }
}
