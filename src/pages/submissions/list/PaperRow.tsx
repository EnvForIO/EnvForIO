/**
 * One paper in the list: the user's role as a dot, the title with the venue
 * under it, number, score, the day it was sent and where it is. In a narrow
 * window the number and then the day join the line under the title.
 */
import { startBig } from '@/i18n/words'
import { useTranslation } from 'react-i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { formatDate, fullDay, parseDate, shortDay } from '@/lib/day-label'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import {
  allText,
  dayInText,
  decisionDay,
  decisionText,
  isQuiet,
  nextText,
  notedText,
  plannedFor,
  roleText,
  roundText,
  statusText,
  URGENCY_TEXT,
} from '../words'
import { useSubmissionList } from './list-store'
import { PaperLine } from './PaperLine'
import { ROLE_COLOR } from './roles'
import { averageText, scoresText } from './scores'
import { rolesOf, type Grouping } from './tally'

/** The columns of the rows and of the line that names them. By the room of
 *  the list, in rem: with large text a window is narrow sooner. */
const COLUMNS =
  'grid gap-x-3.5 grid-cols-[1rem_minmax(0,1fr)_6.25rem_13rem] @min-[53rem]:grid-cols-[1rem_minmax(0,1fr)_6.25rem_5.5rem_16rem] @min-[63rem]:grid-cols-[1rem_minmax(0,1fr)_9rem_6.25rem_5.5rem_16rem]'
const FROM_NARROW = 'hidden @min-[53rem]:block' // the day it was sent
const FROM_WIDE = 'hidden @min-[63rem]:block' // its number

/** The names of the columns; each row says what is what for screen readers. */
export function ColumnHeads() {
  const { t } = useTranslation()
  return (
    <div aria-hidden className={cn(COLUMNS, 'text-xs text-muted-foreground')}>
      <span className="col-start-2">{t('submissions.list.column.title')}</span>
      <span className={FROM_WIDE}>{t('submissions.list.column.number')}</span>
      <span>{t('submissions.list.column.score')}</span>
      <span className={FROM_NARROW}>{t('submissions.list.column.sent')}</span>
      <span className="text-end">{t('submissions.list.column.status')}</span>
    </div>
  )
}

export function PaperRow({
  submission: s,
  today,
  by,
  tabStop,
  onFold,
}: {
  submission: Submission
  today: string
  by: Grouping | null // null: it is the only one
  tabStop: string | undefined
  onFold?: () => void
}) {
  const { t } = useTranslation()
  const sent = shortDay(parseDate(s.submittedOn), parseDate(today))
  const isToLook = useSubmissionList(state =>
    state.asked.slice(1).some(one => one.id === s.id)
  )
  const ask = useSubmissionList(state => state.ask)
  const under = underStatus()
  const status = statusText(s, today, t)

  return (
    <PaperLine
      submission={s}
      place="row"
      tabStop={tabStop}
      onFold={onFold}
      className={cn(COLUMNS, 'items-start py-1.5!')}
    >
      <span
        {...tip(startBig(roleText(s, t)))}
        className={cn(
          'relative flex h-5 items-center gap-0.5',
          !s.counts && 'opacity-50'
        )}
      >
        {rolesOf(s).map(role => (
          <span
            key={role}
            className="size-2 shrink-0 rounded-full"
            style={{ background: ROLE_COLOR[role] }}
          />
        ))}
        <span className="sr-only">{roleText(s, t)}</span>
      </span>
      <span className="relative flex min-w-0 flex-col">
        <span
          data-tip-on-focus
          className={cn(
            'line-clamp-2 text-ui wrap-anywhere',
            !s.counts && 'text-muted-foreground line-through'
          )}
        >
          {s.title}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {/* What the group says already is not said again. */}
          {by === 'venue' ? s.publisher || s.venue : s.venue}
          {s.number !== '' && (
            <span className="@min-[63rem]:hidden">
              {t('list.separator')}
              {t('submissions.list.no', { number: s.number })}
            </span>
          )}
          <span className="@min-[53rem]:hidden">
            {t('list.separator')}
            {t('submissions.list.sent', {
              day: dayInText(s.submittedOn, today),
            })}
          </span>
        </span>
      </span>
      <span
        className={cn(
          FROM_WIDE,
          'relative truncate text-xs leading-5 text-muted-foreground tabular-nums'
        )}
      >
        {s.number || '–'}
      </span>
      <Score submission={s} />
      <span
        {...tip(fullDay(parseDate(s.submittedOn)))}
        className={cn(
          FROM_NARROW,
          'relative truncate text-xs leading-5 text-muted-foreground tabular-nums'
        )}
      >
        {sent}
      </span>
      <span className="relative flex min-w-0 flex-col text-end">
        {/* On the row's focus N does the same. */}
        <button
          type="button"
          tabIndex={-1}
          {...tip(
            [status, roundText(s, t), t('submissions.list.note')]
              .filter(Boolean)
              .join('\n'),
            'N'
          )}
          onClick={e => {
            e.stopPropagation()
            ask([{ id: s.id, place: 'row' }])
          }}
          className={cn(
            '-mx-1 line-clamp-2 max-w-[calc(100%+0.5rem)] self-end rounded-sm px-1 text-end text-ui group-hover:bg-neutral group-focus-visible:bg-neutral hover:bg-foreground/15! active:bg-foreground/20!',
            s.counts
              ? s.outcome === 'Accepted'
                ? 'text-finished'
                : isQuiet(s, today) && 'text-soon'
              : 'text-muted-foreground'
          )}
        >
          {status}
        </button>
        <span
          {...tip(under.tip)}
          className={cn(
            'line-clamp-2 text-xs text-balance',
            isToLook
              ? 'font-medium text-primary'
              : under.urgency
                ? URGENCY_TEXT[under.urgency]
                : 'text-muted-foreground'
          )}
        >
          {under.text}
        </span>
      </span>
    </PaperLine>
  )

  /** Under where it is: what is worth knowing with it, else from when that
   *  is. The day it was noted is always in the tip. */
  function underStatus(): {
    text: string
    urgency?: 'late' | 'soon' | null
    tip?: string
  } {
    const noted = notedText(s, today, t)
    if (isToLook) return { text: t('submissions.list.toLook'), tip: noted }
    const isGone = s.outcome === 'Rejected' || s.outcome === 'Withdrawn'
    if (s.next)
      return {
        text: t('submissions.list.sentOn', { venue: s.next.venue }),
        tip: undefined,
      }
    const venue = plannedFor(s)
    if (venue !== null)
      return { text: t('submissions.list.plannedFor', { venue }), tip: noted }
    if (isGone && by !== null)
      return { text: t('submissions.list.notCounted'), tip: noted }
    const next = nextText(s, today, t)
    // The next date is what one looks for, also where it is said above.
    if (next)
      return {
        ...next,
        text: next.brief ?? next.text,
        tip: `${allText(s, today, t)}\n${noted}`,
      }
    const decision = decisionDay(s, today)
    const last = s.decisionTo ?? s.decisionFrom
    if (decision && last && last >= today && s.outcome === null)
      return {
        text: t('submissions.list.decision', { day: decision }),
        tip: noted,
      }
    if (s.wroteEditorOn && s.wroteEditorOn >= s.stageSince)
      return {
        text: t('submissions.list.wrote', {
          day: dayInText(s.wroteEditorOn, today),
        }),
        tip: noted,
      }
    const day = dayInText(formatDate(new Date(s.notedAt)), today)
    return { text: t('submissions.list.noted', { day }), tip: noted }
  }
}

function Score({ submission: s }: { submission: Submission }) {
  const { t } = useTranslation()
  const average = averageText(s)
  // The status says it while the revision is written, and once it is decided.
  const decision =
    s.outcome === null && s.stage !== 'Revision' ? decisionText(s) : ''
  const isEmpty = average === null && s.overall === null && decision === ''
  return (
    <span
      {...tip(scoresText(s, t) ?? undefined)}
      className="relative flex min-w-0 flex-col text-xs leading-5 text-muted-foreground tabular-nums"
    >
      {isEmpty && '–'}
      {average !== null && (
        <span className="truncate">
          <span className={cn('text-ui', s.counts && 'text-foreground')}>
            {average}
          </span>
          {s.scoreMax !== null &&
            ` ${t('submissions.list.outOf', { max: s.scoreMax })}`}
        </span>
      )}
      {s.overall !== null && (
        <span className="truncate">
          {t('submissions.list.overall', { score: s.overall })}
        </span>
      )}
      {decision !== '' && <span className="truncate">{decision}</span>}
    </span>
  )
}
