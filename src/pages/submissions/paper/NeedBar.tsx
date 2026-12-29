/**
 * What is needed now: a row for each thing (`things.ts`), the next one first,
 * and under it where the submission is; what else the site can say is asked
 * there: on a click, and by itself after the site was opened from here.
 */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveFact } from '@/api/submission-edits'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useSubmissionList } from '../list/list-store'
import { deedsFor, deedText } from '../list/steps'
import { useNote } from '../list/use-note'
import { NoteStep } from '../NoteStep'
import { isQuiet, notedText, plannedFor, statusText } from '../words'
import { NeedRow } from './NeedRow'
import { thingsOf } from './things'
import { useSteady } from './use-steady'

/** The pale fill of a notice, by how near it is; petrol when there is time. */
const URGENCY_FILL = { late: 'bg-error-muted', soon: 'bg-warning-muted' }

export function NeedBar({
  submission: s,
  onSave,
}: {
  submission: Submission
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const today = useToday()
  const isAsked = useSubmissionList(
    ({ asked: [first] }) => first?.id === s.id && first.place === 'page'
  )
  const box = useSteady<HTMLDivElement>()
  if (!today) return null
  const things = thingsOf(s, today, t)
  const [first] = things

  return (
    <div ref={box} className="mt-2 flex flex-col gap-2">
      {first && (
        <ul
          className={cn(
            'flex flex-col gap-1 rounded-xl px-4 py-2.5',
            first.next.urgency
              ? URGENCY_FILL[first.next.urgency]
              : 'bg-info-muted'
          )}
        >
          {things.map((thing, i) => (
            <NeedRow
              key={thing.own?.id ?? 'needed'}
              submission={s}
              thing={thing}
              isFirst={i === 0}
              // The question is what to answer while it is open.
              isFilled={i === 0 && !isAsked}
              onSave={onSave}
            />
          ))}
        </ul>
      )}
      <Status
        submission={s}
        today={today}
        isAsked={isAsked}
        hasDeeds={things.every(({ own }) => own?.kind === 'Other')}
      />
    </div>
  )
}

function Status({
  submission: s,
  today,
  isAsked,
  hasDeeds,
}: {
  submission: Submission
  today: string
  isAsked: boolean
  hasDeeds: boolean // the bar does not show them
}) {
  const { t } = useTranslation()
  const button = useRef<HTMLButtonElement>(null)
  const ask = useSubmissionList(state => state.ask)
  const answered = useSubmissionList(state => state.answered)
  const { did, isPending } = useNote(s)
  const done = () => {
    answered()
    // It is back once the question is gone.
    requestAnimationFrame(() => button.current?.focus())
  }
  const venue = plannedFor(s)
  // The question says where it is, too.
  if (isAsked)
    return (
      <div className="py-2">
        <NoteStep submission={s} autoFocus hasDeeds={hasDeeds} onDone={done} />
      </div>
    )
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-3 text-ui">
      <span
        className={cn(
          s.outcome === 'Accepted'
            ? 'text-finished'
            : isQuiet(s, today) && 'text-soon'
        )}
      >
        {statusText(s, today, t)}
      </span>
      {venue !== null && (
        <span>{t('submissions.list.plannedFor', { venue })}</span>
      )}
      <span className="text-muted-foreground">{notedText(s, today, t)}</span>
      <Button
        ref={button}
        size="sm"
        variant="ghost"
        className="-ms-3"
        onClick={() => ask([{ id: s.id, place: 'page' }])}
      >
        {t('submissions.list.note')}
      </Button>
      {/* About the paper, not about a date in the bar. */}
      {deedsFor(s).includes('WroteToEditor') && (
        <Button
          size="sm"
          variant="ghost"
          className="-ms-3"
          disabled={isPending}
          onClick={() => did('WroteToEditor')}
        >
          {deedText('did', 'WroteToEditor', s, t)}
        </Button>
      )}
    </div>
  )
}
