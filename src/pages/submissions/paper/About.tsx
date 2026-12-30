/**
 * Scores, dates and history. While a reply or a revision is being written
 * the user can fold them to one line, so that the reviews and the points have
 * the page. Not by itself: then its dates matter most.
 */
import { inRow } from '@/i18n/words'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import { useSaveReviews, type SaveFact } from '@/api/submission-edits'
import { useSubmissionEvents } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import type { Review, Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { averageText } from '../list/scores'
import { dateName, kindName, openDates } from '../dates'
import { dueText } from '../due'
import { useSubmissionList } from '../list/list-store'
import { dayInText, decisionDay } from '../words'
import { Dates } from './Dates'
import { History } from './History'
import { overallOf } from './overall'
import type { Round } from './rounds'
import { Scores } from './Scores'

export function About({
  submission: s,
  reviews,
  earlier,
  canFold,
  onSave,
}: {
  submission: Submission
  reviews: Review[] // of the last round
  earlier: Round[]
  canFold: boolean
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const { data: events = [] } = useSubmissionEvents(s.id)
  const { review } = useSaveReviews(s.id)
  const isOpen = !useSubmissionList(state => state.isAboutFolded)
  const fold = useSubmissionList(state => state.foldAbout)
  const ask = useSubmissionList(state => state.ask)
  const all = (
    <div className="grid gap-x-12 gap-y-7 @min-[48rem]:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <Scores
          submission={s}
          reviews={reviews}
          earlier={earlier}
          onDecide={() => ask([{ id: s.id, place: 'page' }])}
          onSave={onSave}
          onScore={(id, score) => void review(id, { score })}
        />
        <Dates submission={s} events={events} onSave={onSave} />
      </div>
      <History submission={s} events={events} />
    </div>
  )
  if (!canFold) return <div className="mt-4">{all}</div>
  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => fold(isOpen)}
        className="-mx-2 flex min-h-8 max-w-full flex-wrap items-center gap-x-5 rounded-md px-2 text-start text-ui hover:bg-accent"
      >
        <span className="flex shrink-0 items-center gap-1.5 text-primary">
          {t('submissions.paper.about')}
          <ChevronDownIcon className={cn('size-3.5', isOpen && 'rotate-180')} />
        </span>
        {!isOpen && <InShort submission={s} reviews={reviews} />}
      </button>
      {isOpen && <div className="mt-2 mb-4">{all}</div>}
    </div>
  )
}

/** "Average 6.3 of 10", "Reviewers 6, 5 (was 4), 8", "Overall 3.5 of 5",
 *  "Decision Major revision", "Rebuttal due Thu 04:00" */
function InShort({
  submission: s,
  reviews,
}: {
  submission: Submission
  reviews: Review[]
}) {
  const { t } = useTranslation()
  const today = useToday()
  const average = averageText(s)
  const [next] = openDates(s)
  const dueWhen = (what: string, when: string) =>
    t('submissions.around.dueWhen', { what, when })
  const decided = today && s.outcome === null && decisionDay(s, today)
  const due =
    s.dueAt !== null && s.needs !== null && s.needs !== 'ChooseNext'
      ? dueWhen(kindName(s.needs, s.kind, t), dueText(s.dueAt))
      : next && today
        ? dueWhen(
            dateName(next, s.kind, t),
            next.dueAt === null
              ? dayInText(next.day, today)
              : dueText(next.dueAt)
          )
        : null
  const each = s.scores.map(({ score, before }) =>
    before === null
      ? String(score)
      : t('submissions.paper.scoreWas', { score, before })
  )
  const outOf = (max: number | null) =>
    max === null ? '' : t('submissions.paper.outOf', { max })
  const overall = overallOf(s, reviews)
  const facts = [
    { what: 'average', value: average, after: outOf(s.scoreMax) },
    { what: 'reviewers', value: inRow(...each) },
    { what: 'overall', value: overall.score, after: outOf(overall.max) },
    { what: 'decision', value: s.decision },
    { what: 'expected', value: decided },
    { what: 'due', value: due },
  ].filter(({ value }) => value !== null && value !== '' && value !== false)
  return facts.map(({ what, value, after }) => (
    <span
      key={what}
      className="truncate leading-8 text-muted-foreground tabular-nums"
    >
      {t(`submissions.paper.short.${what}`)}{' '}
      <span
        className={cn(
          !['expected', 'due'].includes(what) && 'font-medium text-foreground'
        )}
      >
        {value}
      </span>{' '}
      {after}
    </span>
  ))
}
