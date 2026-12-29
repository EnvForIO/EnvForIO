/**
 * What is said of an idea in few words: when its venue is due, and the one
 * line under its title in the list.
 */
import type { TFunction } from 'i18next'
import { clock, daysBetween, inText, shortDay } from '@/lib/day-label'
import type { Conference, Idea } from '@/lib/tauri-bindings'
import { findVenue, nextRound } from '@/pages/conferences/deadline'
import { daysTo, parseDate } from '@/pages/tasks/dates'
import { isPastDeadlines } from './status'

/** What the words depend on beside the idea. */
export interface Around {
  today: string // 'YYYY-MM-DD'
  now: number // Unix ms
  conferences: Conference[]
}

export interface When {
  text: string // "MICCAI 2027, 58 days left"
  urgency: 'late' | 'soon' | null
}

const SOON = 7 // days

const isRound = (idea: Idea, { now, conferences }: Around) => {
  const venue = findVenue(conferences, idea.venue)
  const round = venue && nextRound(venue, now)
  return venue && round
    ? { name: `${venue.title} ${round.edition.year}`, at: round.at }
    : null
}

/** Its own deadline, else its venue's next round; the venue alone once the
 *  deadline is behind it. */
export function whenOf(idea: Idea, around: Around, t: TFunction): When | null {
  const { venue, deadline, status } = idea
  if (isPastDeadlines(status)) {
    const text =
      venue ||
      (deadline && shortDay(parseDate(deadline), parseDate(around.today)))
    return text ? { text, urgency: null } : null
  }
  const round = deadline ? null : isRound(idea, around)
  const days = deadline
    ? daysTo(deadline, around.today)
    : round && daysBetween(parseDate(around.today), new Date(round.at))
  if (days === null) return venue ? { text: venue, urgency: null } : null
  const left =
    days < 0
      ? t('ideas.daysOver', { count: -days })
      : days === 0
        ? t('ideas.dueToday')
        : t('ideas.daysLeft', { count: days })
  return {
    text: [round?.name ?? venue, left].filter(Boolean).join(', '),
    urgency: days < 0 ? 'late' : days <= SOON ? 'soon' : null,
  }
}

/** "02:14", "yesterday", "Dec 12". */
function ended(at: number, { now }: Around): string {
  const day = shortDay(new Date(at), new Date(now))
  return daysBetween(new Date(at), new Date(now)) <= 0 ? clock(at) : inText(day)
}

const FRESH = 1 // days a run that ended comes before the open questions

/** The one thing about it that is worth a look. */
function newsOf(idea: Idea, around: Around, t: TFunction): string | null {
  const { lastRunAt, openProblems } = idea
  if (idea.isRunning) return t('ideas.news.running')
  const run =
    lastRunAt !== null &&
    t('ideas.news.ended', { at: ended(lastRunAt, around) })
  const isFresh =
    lastRunAt !== null &&
    daysBetween(new Date(lastRunAt), new Date(around.now)) <= FRESH
  if (run && isFresh) return run
  if (openProblems > 0) return t('ideas.openProblems', { count: openProblems })
  return run || null
}

/** Under its title in the list: where it stands and the news, or when it was
 *  touched last if there is neither. */
export function listLine(
  idea: Idea,
  around: Around,
  t: TFunction,
  where?: string // its paper is: "AAMAS 2027, reviews out"
): { when: When | null; news: string | null } {
  const isShelved = isPastDeadlines(idea.status) || idea.status === 'OnHold'
  const due = where ? { text: where, urgency: null } : whenOf(idea, around, t)
  if (isShelved) {
    // Where the paper is says that it was submitted.
    const isSaid = where !== undefined && idea.status === 'Submitted'
    const text = [!isSaid && t(`ideas.status.${idea.status}`), due?.text]
    return {
      when: { text: text.filter(Boolean).join(', '), urgency: null },
      news: null,
    }
  }
  const news = newsOf(idea, around, t)
  if (due || news) return { when: due, news }
  const touched = shortDay(new Date(idea.touchedAt), new Date(around.now))
  return {
    when: null,
    news: t('ideas.news.touched', { at: inText(touched) }),
  }
}
