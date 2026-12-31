/**
 * "What does it say now?": the question, its answers, of which "No change" is
 * chosen at first, and under them only what is still to say of the chosen
 * one. Nothing is noted before Save.
 */
import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useToday } from '@/api/tasks'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Need, Step, Submission } from '@/lib/tauri-bindings'
import { isEnter } from '@/lib/keys'
import { DECISIONS, kindName, openDates } from './dates'
import { DueField, type Due } from './DueField'
import { Answers } from './list/Answers'
import { DecisionField } from './list/DecisionField'
import { EMPTY, useNoteDrafts, type NoteDraft } from './list/note-draft'
import { PastDay } from './list/PastDay'
import {
  deedsFor,
  deedText,
  endsWaiting,
  LOOKS,
  lookOn,
  NEED_AFTER,
  newsFor,
  usualLook,
  type Look,
  type News,
} from './list/steps'
import { LAST, momentOf } from './due'
import { useNote } from './list/use-note'
import { dayInText, notedText, statusText, venueDay } from './words'
import { gap } from '@/i18n/words'

/** The two that a revision usually is are answers of their own; what else it
 *  can be called stands under "Decision". */
const REVISIONS = DECISIONS.RevisionAsked.slice(0, 2)

const NO_CHANGE = 'NoChange'

interface Answer {
  news: News
  decision?: string // that it stands for
}

const answersFor = (s: Submission): Answer[] =>
  newsFor(s).flatMap((news): Answer[] =>
    news === 'RevisionAsked'
      ? REVISIONS.map(decision => ({ news, decision }))
      : [{ news }]
  )

/** In a line of its own under the paper it is about; it brings no space or
 *  frame along. */
export function NoteStep({
  submission: s,
  onDone,
  autoFocus = false,
  progress,
  onSkip,
  onShowDates,
  hasDeeds = true,
}: {
  submission: Submission
  onDone?: () => void // also for "Cancel"
  autoFocus?: boolean
  /** One of several papers: which, "2 of 3", and on to the next. */
  progress?: string
  onSkip?: () => void
  /** To the paper's page, where a day that is in the way is corrected. */
  onShowDates?: () => void
  /** What the user can have done, unless it stands beside the question. */
  hasDeeds?: boolean
}) {
  const { t } = useTranslation()
  const today = useToday()
  const titleId = useId()
  const note = useNote(s)
  const draft = useNoteDrafts(state => state.drafts[s.id]) ?? EMPTY
  const write = useNoteDrafts(state => state.write)
  const drop = useNoteDrafts(state => state.drop)
  const set = (change: Partial<NoteDraft>) => write(s.id, change)
  const { since, dues, decisions, look, problem } = draft
  // The paper may have moved on since it was typed.
  const news = draft.news && newsFor(s).includes(draft.news) ? draft.news : null
  const mayReply = draft.mayReply ?? s.kind === 'Conference'
  useEffect(() => {
    // Half a date is only in its field, which starts afresh.
    const { drafts } = useNoteDrafts.getState()
    const typed = Object.entries(drafts[s.id]?.dues ?? {})
    if (typed.some(([, due]) => due === 'incomplete'))
      write(s.id, {
        dues: Object.fromEntries(typed.filter(([, d]) => d !== 'incomplete')),
      })
  }, [s.id, write])
  const problemId = useId()
  const dueBox = useRef<HTMLDivElement>(null)
  if (!today) return null

  const need =
    news === 'RevisionAsked' ||
    news === 'Accepted' ||
    (news === 'ReviewsOut' && mayReply)
      ? NEED_AFTER[news]
      : null
  const due = need && dueOf(need)
  const asksLook = news === null || !endsWaiting(news, mayReply)
  // Where the paper is after the news: reviews that are out need no look.
  const after =
    news === 'WithEditor' || news === 'InReview' || news === 'ReviewsOut'
      ? { ...s, stage: news, outcome: null }
      : s
  const again = look ?? usualLook(after, today)

  // Else the day would be dropped with it.
  const isIncomplete = due === 'incomplete'
  const leave = (go: (() => void) | undefined) => {
    drop(s.id)
    go?.()
  }
  const goOn = () => leave(onSkip ?? onDone)

  const keep = async (step: Step, message: string) => {
    set({ problem: null })
    const why = await note.send(step, message, {
      since: news === null ? null : (since ?? today),
      lookOn: asksLook ? lookOn(again, today) : null,
    })
    if (why === null) goOn()
    else set({ problem: why })
  }
  const save = () => {
    if (isIncomplete || note.isPending) return
    if (news !== null) return keepNews(news)
    void keep({ type: 'NoChange' }, t('submissions.step.told.NoChange'))
  }
  const keepNews = (what: News) => {
    const dueAt = due === 'incomplete' ? null : due
    const decision = decisions[what]?.trim() ?? ''
    const step: Step =
      what === 'ReviewsOut'
        ? { type: what, reply: mayReply, dueAt }
        : what === 'RevisionAsked' || what === 'Accepted'
          ? { type: what, dueAt, decision }
          : what === 'Rejected'
            ? { type: what, decision }
            : { type: what }
    const title = s.title
    void keep(
      step,
      what === 'RevisionAsked' && decision
        ? t('submissions.step.told.decided', { decision, title })
        : t(`submissions.step.told.${what}`, { title })
    )
  }

  const toDates = onShowDates && (
    <>
      {gap()}
      <button
        type="button"
        onClick={onShowDates}
        className="ms-2 rounded-sm text-primary hover:underline"
      >
        {t('submissions.step.showDates')}
      </button>
    </>
  )

  const answers = answersFor(s).map(answer => ({
    ...answer,
    text: answer.decision ?? t(`submissions.step.news.${answer.news}`),
    isOn:
      news === answer.news &&
      (!answer.decision || decisions[news] === answer.decision),
  }))
  const choices = [
    {
      key: NO_CHANGE,
      text: t('submissions.step.NoChange'),
      isOn: news === null,
    },
    ...answers.map(({ text, isOn }) => ({ key: text, text, isOn })),
  ]
  const choose = (key: string) => {
    const { news: one = null, decision } =
      answers.find(({ text }) => text === key) ?? {}
    set({
      news: one,
      problem: null,
      decisions:
        one && decision ? { ...decisions, [one]: decision } : decisions,
    })
  }

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      onKeyDown={e => {
        // As in a form, from its fields; a button has its own Enter.
        if (isEnter(e) && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          save()
          return
        }
        if (e.key !== 'Escape' || e.defaultPrevented || !onDone) return
        e.preventDefault()
        e.stopPropagation()
        leave(onDone)
      }}
      className="flex flex-col items-start gap-3"
    >
      <p id={titleId} className="text-ui">
        <span className="font-medium">{t('submissions.step.title')}</span>{' '}
        <span className="text-muted-foreground">
          {t('submissions.step.before', {
            noted: notedText(s, today, t),
            status: statusText(s, today, t),
          })}
        </span>
        {progress && (
          <span className="ms-3 text-xs text-muted-foreground">{progress}</span>
        )}
      </p>
      <Answers
        labelledBy={titleId}
        choices={choices}
        autoFocus={autoFocus}
        onChoose={choose}
        // The date is what is left to say. Its field is there after this.
        onClicked={() =>
          requestAnimationFrame(() =>
            dueBox.current?.querySelector('input')?.focus()
          )
        }
      />

      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-ui">
        {news !== null && (
          <Line label={t('submissions.step.since')}>
            <PastDay
              value={since ?? today}
              onChange={day => set({ since: day, problem: null })}
              className="w-36"
            />
            <FieldNote id={problemId} className="mt-1 empty:hidden">
              {problem}
              {problem && toDates}
            </FieldNote>
          </Line>
        )}
        {news === 'ReviewsOut' && (
          <Line label={t('submissions.step.mayReply')}>
            <Segmented
              label={t('submissions.step.mayReply')}
              value={mayReply ? 'yes' : 'no'}
              options={[
                { value: 'yes', label: t('submissions.step.yes') },
                { value: 'no', label: t('submissions.step.no') },
              ]}
              onChange={to => set({ mayReply: to === 'yes' })}
            />
          </Line>
        )}
        {(news === 'RevisionAsked' ||
          news === 'Accepted' ||
          news === 'Rejected') && (
          <Line label={t('submissions.step.decision')}>
            <DecisionField
              elsewhere={REVISIONS}
              usual={
                news === 'RevisionAsked'
                  ? DECISIONS[news].slice(REVISIONS.length)
                  : DECISIONS[news]
              }
              value={decisions[news] ?? ''}
              onChange={to => set({ decisions: { ...decisions, [news]: to } })}
            />
          </Line>
        )}
        {need && (
          <Line label={kindName(need, s.kind, t)}>
            <div ref={dueBox} className="max-w-72">
              <DueField
                key={need}
                value={typeof due === 'number' ? due : null}
                onChange={to => set({ dues: { ...dues, [need]: to } })}
              />
            </div>
          </Line>
        )}
        {asksLook && (
          <Line label={t('submissions.step.lookAgain')}>
            <Select
              value={again}
              onValueChange={to => set({ look: to as Look })}
            >
              <SelectTrigger aria-label={t('submissions.step.lookAgain')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOOKS.map(one => (
                  <SelectItem key={one} value={one}>
                    {lookText(one, venueDay(after, today))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Line>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-1.5">
        <Button
          size="sm"
          loading={note.isPending}
          whyDisabled={
            isIncomplete ? t('submissions.step.needsDate') : undefined
          }
          onClick={save}
        >
          {t('submissions.step.save')}
        </Button>
        {onSkip && (
          <Button size="sm" variant="ghost" onClick={() => leave(onSkip)}>
            {t('submissions.step.skip')}
          </Button>
        )}
        {onDone && (
          <Button size="sm" variant="ghost" onClick={() => leave(onDone)}>
            {t('submissions.step.cancel')}
          </Button>
        )}
        {hasDeeds &&
          news === null &&
          deedsFor(s).map(deed => (
            <Button
              key={deed}
              size="sm"
              variant="ghost"
              onClick={() =>
                void note
                  .deed(deed)
                  .then(why => (why === null ? goOn() : set({ problem: why })))
              }
            >
              {deedText('did', deed, s, t)}
            </Button>
          ))}
        {news === null && problem && (
          <p role="alert" className="ms-3 text-xs text-destructive">
            {problem}
            {toDates}
          </p>
        )}
        {isIncomplete && (
          <p role="status" className="ms-3 text-xs text-destructive">
            {t('submissions.step.needsDate')}
          </p>
        )}
      </div>
    </div>
  )

  /** As typed here, else the date of this kind the user knew before. */
  function dueOf(kind: Need): Due {
    const typed = dues[kind]
    if (typed !== undefined) return typed
    const known = openDates(s).find(date => date.kind === kind)
    if (!known) return null
    return known.dueAt ?? momentOf({ day: known.day, time: LAST }, 'mine')
  }

  function lookText(one: Look, day: string | null): string {
    return one === 'none' && day !== null && today
      ? t('submissions.step.look.venueDay', { day: dayInText(day, today) })
      : t(`submissions.step.look.${one}`)
  }
}

function Line({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <>
      <span className="flex min-h-9 items-center self-start text-muted-foreground">
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </>
  )
}
