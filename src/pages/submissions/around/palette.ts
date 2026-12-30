/** Submissions in the search (Ctrl+K): by title, venue, number, publisher,
 *  decision or the name of a date, and how one looks as a row. */
import { inRow } from '@/i18n/words'
import { createElement } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { SendIcon } from 'lucide-react'
import { useSubmissions } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { TextAbout } from '@/components/command-palette/PreviewPane'
import type { Group, Row } from '@/components/command-palette/rows'
import { rankOf } from '@/lib/commands/match'
import type { Submission } from '@/lib/tauri-bindings'
import { shortDate } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'
import { nextText, roleText } from '../words'
import { dueItems, itemWords } from './due-items'
import { whereText } from './turn'

const FEW = 5 // dates in the preview

/** What the preview says: what is due, the next first, then the facts. */
function aboutText(s: Submission, today: string, t: TFunction): string {
  const due = dueItems(s).sort((a, b) =>
    (a.finishOn ?? '').localeCompare(b.finishOn ?? '')
  )
  const more = due.length - FEW
  return [
    ...due.slice(0, FEW).map(item => itemWords(item, today, t).text),
    more > 0 && t('submissions.around.more', { count: more }),
    s.needs === 'ChooseNext' && nextText({ ...s, dates: [] }, today, t)?.text,
    t('submissions.around.sentOn', { date: shortDate(s.submittedOn, today) }),
    inRow(s.publisher, s.number, roleText(s, t)),
  ]
    .filter(Boolean)
    .join('\n')
}

export const submissionRow = (
  s: Submission,
  today: string,
  t: TFunction
): Row => ({
  id: `submission ${s.id}`,
  icon: SendIcon,
  title: s.title,
  byline: whereText(s, today, t),
  about: createElement(TextAbout, { text: aboutText(s, today, t) }),
  run: () => useUIStore.getState().openSubmission(s.id),
})

/** The best few. A number or a venue is as good a name as the title. */
export function findSubmissions(all: Submission[], search: string) {
  return all
    .flatMap(s => {
      const names = [s.title, s.venue, s.number].filter(Boolean)
      const dates = s.dates.map(date => date.name)
      const about = [...names, s.publisher, s.decision, ...dates].join(' ')
      const ranks = names
        .map(name => rankOf(name, about, search))
        .filter(rank => rank !== null)
      return ranks.length > 0 ? [{ thing: s, rank: Math.min(...ranks) }] : []
    })
    .sort(
      (a, b) =>
        a.rank - b.rank || Number(b.thing.counts) - Number(a.thing.counts)
    )
}

export function useSubmissionGroup(search: string, each: number): Group {
  const { t } = useTranslation()
  const today = useToday()
  const { data: all = [] } = useSubmissions()
  const found =
    search.trim() === '' || !today
      ? []
      : findSubmissions(all, search).slice(0, each)
  return {
    id: 'submissions',
    rank: found[0]?.rank ?? 4,
    rows: found.map(({ thing }) => submissionRow(thing, today ?? '', t)),
  }
}
