/** What became of a submission, step by step, the last one first. A click on a
 *  line corrects it; a step noted by mistake goes with its cross. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DayText } from '@/components/DayText'
import { IconButton } from '@/components/IconButton'
import { XIcon } from '@/components/marks'
import type {
  Submission,
  SubmissionEvent,
  VenueKind,
} from '@/lib/tauri-bindings'
import { Rest } from '@/pages/ideas/Part'
import { split } from '@/pages/ideas/parts'
import { eventText, planText } from './event-text'
import { StepFact } from './StepFact'
import { useDeleteStep } from './use-delete-step'

const SHOWN = 5

export function History({
  submission: s,
  events,
}: {
  submission: Submission
  events: SubmissionEvent[]
}) {
  const { t } = useTranslation()
  const { deleteStep } = useDeleteStep()
  const newest = [...events].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id - a.id
  )
  /** "R1" once that was sent. */
  const roundAt = ({ id }: SubmissionEvent) =>
    events
      .filter(e => e.what === 'RevisionSent' && e.id < id)
      .sort((a, b) => b.id - a.id)[0]?.detail ?? ''
  const [shown, older] = split(newest, SHOWN)
  const row = (event: SubmissionEvent) => (
    <Line
      key={event.id}
      event={event}
      venue={s.kind}
      name={
        event.what === 'Planned'
          ? planText(event, events, s, t)
          : eventText(event, s.kind, t, roundAt(event))
      }
      onDelete={deleteStep}
    />
  )
  return (
    <section aria-labelledby="submission-history">
      <h3 id="submission-history" tabIndex={-1} className="outline-none">
        {t('submissions.paper.history')}
      </h3>
      <ol>{shown.map(row)}</ol>
      {older.length > 0 && (
        <Rest label={t('submissions.paper.older', { count: older.length })}>
          <ol>{older.map(row)}</ol>
        </Rest>
      )}
    </section>
  )
}

const TEXT = 'flex min-w-0 flex-1 items-baseline gap-4 py-1 text-start'

function Line({
  event,
  venue,
  name,
  onDelete,
}: {
  event: SubmissionEvent
  venue: VenueKind
  name: string
  onDelete: (id: number, name: string) => void
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const text = (
    <>
      <span className="min-w-0 flex-1 break-words">{name}</span>
      <DayText date={event.date} className="shrink-0 text-muted-foreground" />
    </>
  )
  // The day it was submitted is a fact of the paper: it is among the dates.
  if (event.what === 'Submitted')
    return (
      <li className="flex min-h-7 pe-7 text-ui">
        <span className={TEXT}>{text}</span>
      </li>
    )
  return (
    <li className="-mx-2 flex min-h-7 rounded-md px-2 text-ui hover:bg-accent has-data-[state=open]:bg-accent">
      <StepFact
        event={event}
        name={name}
        venue={venue}
        isOpen={isOpen}
        onOpen={setIsOpen}
        heading="submission-history"
      >
        <button type="button" className={TEXT}>
          {text}
        </button>
      </StepFact>
      <IconButton
        label={t('submissions.paper.deleteThis')}
        aria-label={t('submissions.paper.deleteStep', { step: name })}
        data-delete
        className="grid h-7 w-7 shrink-0 place-items-center text-muted-foreground hover:text-foreground"
        onClick={e => {
          // The second click of a double click is on the next line by then.
          if (e.detail > 1) return
          focusBeside(e.currentTarget)
          onDelete(event.id, name)
        }}
      >
        <XIcon className="size-3.5" />
      </IconButton>
    </li>
  )
}

/** On to the next line that can be deleted, before this one goes. */
function focusBeside(button: HTMLElement) {
  const line = button.closest('li')
  const cross = (of?: Element | null) =>
    of?.querySelector<HTMLElement>('[data-delete]')
  const beside =
    cross(line?.nextElementSibling) ??
    cross(line?.previousElementSibling) ??
    document.getElementById('submission-history')
  beside?.focus({ preventScroll: true })
}
