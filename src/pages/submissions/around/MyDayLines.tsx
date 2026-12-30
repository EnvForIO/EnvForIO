/**
 * Submissions at the start of My Day, a line each and only when there is
 * something to say: what the user has to do within a week, what to look at on
 * a venue's site, and a paper deadline, or the target date for a journal, gone
 * by without a submission. A date of the user's own can be ticked here. Of
 * several things due only the first two are named, so that the tasks stay in
 * sight.
 */
import { inRow } from '@/i18n/words'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import {
  useDeclineSubmission,
  useSaveSubmissionDate,
  useSubmissionNews,
  useSubmissions,
} from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { useNow } from '@/hooks/useNow'
import { notice } from '@/lib/notice'
import type {
  SentProject,
  Submission,
  SubmissionDate,
} from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { WHEN_CLASS } from '@/pages/ideas/fact'
import { dateInText } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'
import { useSubmissionDialog } from '../dialog-store'
import { useSubmissionList } from '../list/list-store'
import { useKept } from './kept'
import { itemText, type DueItem } from './due-items'
import { toDo } from './turn'

const NAMED = 2 // things due; the others are behind "3 more"
const LINE = 'flex min-h-7 min-w-0 items-baseline gap-3 text-ui/7'
const ACTION = 'shrink-0 rounded-sm text-primary hover:underline'
const QUIET = 'min-w-0 truncate text-xs text-muted-foreground'

/** Two papers can be planned for one conference: each is asked about. */
const askKey = (p: SentProject) => `${p.projectId} ${p.idea?.id ?? ''}`

const open = (id: number | null) => useUIStore.getState().openSubmission(id)

export function MyDayLines() {
  const { t } = useTranslation()
  const today = useToday()
  const { data: all = [] } = useSubmissions()
  const { data: news } = useSubmissionNews()
  const now = useNow()
  const notYet = useKept(state => state.notYet)
  if (!today) return null

  const due = toDo(all, today, now)
  const look = (news?.toLook ?? []).flatMap(
    id => all.find(s => s.id === id) ?? []
  )
  const ask = (news?.toAsk ?? []).filter(p => notYet[askKey(p)] !== today)
  const [asked] = ask
  if (due.length === 0 && look.length === 0 && !asked) return null

  return (
    <section className="mb-2 flex items-baseline gap-4">
      <h2 className="shrink-0 text-ui font-semibold">
        {t('submissions.title')}
      </h2>
      <div className="flex min-w-0 flex-1 flex-col">
        {due.slice(0, NAMED).map((item, i) => (
          <Due
            key={item.key}
            item={item}
            more={i === NAMED - 1 ? due.length - NAMED : 0}
            today={today}
          />
        ))}
        {look.length > 0 && <Look at={look} />}
        {asked && (
          <Ask
            key={askKey(asked)}
            project={asked}
            more={ask.length - 1}
            today={today}
          />
        )}
      </div>
    </section>
  )
}

function Due({
  item,
  more,
  today,
}: {
  item: DueItem
  more: number
  today: string
}) {
  const { t } = useTranslation()
  const { submission: s, own } = item
  const { text, urgency } = itemText(item, today, t)
  return (
    <div className={LINE}>
      <button
        type="button"
        {...tip(`${text}\n${s.title}`)}
        onClick={() => open(s.id)}
        className="group flex min-w-0 items-baseline gap-3 rounded-sm text-start"
      >
        <span
          className={cn(
            'max-w-full shrink-0 truncate group-hover:underline',
            urgency && WHEN_CLASS[urgency]
          )}
        >
          {text}
        </span>
        <span className={QUIET}>{s.title}</span>
      </button>
      {/* What the venue has a name for is sent, and noted on the page. */}
      {own?.kind === 'Other' && <Tick date={own} today={today} />}
      {more > 0 && (
        <button
          type="button"
          onClick={() => open(null)}
          className={cn(ACTION, 'text-xs')}
        >
          {t('submissions.around.more', { count: more })}
        </button>
      )}
    </div>
  )
}

/** Done with a date of the user's own; the message takes it back. */
function Tick({ date, today }: { date: SubmissionDate; today: string }) {
  const { t } = useTranslation()
  const save = useSaveSubmissionDate()
  const { id, submissionId, kind, name, day, dueAt } = date
  const set = (doneOn: string | null) =>
    save.mutateAsync({
      submissionId,
      id,
      date: { kind, name, day, dueAt, doneOn },
    })
  const tell = (error: unknown) => void toast.error(errorText(error))
  // Promises, not mutate's callbacks: the line is gone by then.
  const tick = () =>
    void set(today).then(
      () =>
        notice(t('undo.finished', { title: name }), {
          action: {
            label: t('undo.undo'),
            onClick: () => void set(null).catch(tell),
          },
        }),
      tell
    )
  return (
    <button
      type="button"
      aria-label={t('submissions.around.markDone', { name })}
      disabled={save.isPending}
      onClick={tick}
      className={ACTION}
    >
      {t('submissions.around.done')}
    </button>
  )
}

/** Stays until each is answered; the list asks about one after the other. */
function Look({ at }: { at: Submission[] }) {
  const { t } = useTranslation()
  const venues = inRow(...new Set(at.map(s => s.venue)))
  return (
    <button
      type="button"
      onClick={() =>
        useSubmissionList.getState().lookThrough(at.map(s => s.id))
      }
      className={cn(LINE, 'group rounded-sm text-start')}
    >
      <span className="shrink-0 text-primary group-hover:underline">
        {t('submissions.around.toLook', { count: at.length })}
      </span>
      <span className={QUIET}>{venues}</span>
    </button>
  )
}

function Ask({
  project: p,
  more,
  today,
}: {
  project: SentProject
  more: number
  today: string
}) {
  const { t } = useTranslation()
  const decline = useDeclineSubmission()
  const askTomorrow = useKept(state => state.askTomorrow)
  const venue = p.venue || p.name
  const { previous } = p
  const isJournal = p.kind === 'Journal'
  const add = () =>
    useSubmissionDialog.getState().open({
      // The title of a paper that was turned down is known from there. A
      // project is often named after its venue: that is no title.
      title: previous
        ? undefined
        : (p.idea?.title ?? (p.name === p.venue ? '' : p.name)),
      previousId: previous?.id,
      author: p.author,
      isCorresponding: p.isCorresponding,
      venue: p.venue,
      kind: p.kind,
      // A conference takes papers until its deadline. A target date for a
      // journal says nothing of the day it was sent.
      submittedOn: isJournal ? undefined : p.deadline,
      projectId: p.projectId,
      ideaId: p.idea?.id ?? null,
    })
  // A promise, not mutate's callbacks: the line is gone by then.
  const never = () =>
    void decline
      .mutateAsync({ projectId: p.projectId, ideaId: p.idea?.id ?? null })
      .then(
        () => toast(t('submissions.around.notAsked', { venue })),
        error => toast.error(errorText(error))
      )
  return (
    <div className={cn(LINE, 'flex-wrap gap-y-0')}>
      <span className="min-w-0 truncate" {...tip(p.name)}>
        {t(`submissions.around.ask.${p.kind}`, {
          venue,
          date: dateInText(p.deadline, today),
        })}
      </span>
      {p.idea && <span className={QUIET}>{p.idea.title}</span>}
      <button type="button" onClick={add} className={ACTION}>
        {t('submissions.around.yes')}
      </button>
      <button
        type="button"
        {...tip(t('submissions.around.notYetTip'))}
        onClick={() => askTomorrow(askKey(p), today)}
        className={ACTION}
      >
        {t('submissions.around.notYet')}
      </button>
      <button
        type="button"
        disabled={decline.isPending}
        onClick={never}
        className={ACTION}
      >
        {t('submissions.around.never')}
      </button>
      {more > 0 && (
        <span className={cn(QUIET, 'shrink-0')}>
          {t('submissions.around.more', { count: more })}
        </span>
      )}
    </div>
  )
}
