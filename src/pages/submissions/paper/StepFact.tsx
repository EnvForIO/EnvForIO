/**
 * A step that is noted already, to correct: what the venue decided with it,
 * its day, and until when it asked for something. One noted by mistake goes
 * from here. The same from the timeline and from History.
 */
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { useChangeSubmissionEvent } from '@/api/submissions'
import { FieldNote } from '@/components/FieldNote'
import { PropertyRow } from '@/components/PropertyRow'
import { Button } from '@/components/ui/button'
import type { SubmissionEvent, VenueKind } from '@/lib/tauri-bindings'
import { kindName } from '../dates'
import { DueField, type Due } from '../DueField'
import { PastDay } from '../list/PastDay'
import { DecisionWords } from './DecisionWords'
import { decidedBy } from './decided'
import { DeleteButton } from './DeleteButton'
import { FormPopover, type FormOf } from './FormPopover'
import { ASKS, momentIn } from './timeline'
import { useDeleteStep } from './use-delete-step'
import { useLeaveRow, type Heading } from './use-leave-row'

interface Typed {
  date: string
  decision: string
  dueAt: Due
}

export function StepFact({
  event,
  name,
  venue,
  isOpen,
  onOpen,
  heading,
  children,
}: {
  event: SubmissionEvent
  name: string // as History has it: with its round
  venue: VenueKind
  isOpen: boolean
  onOpen: (isOpen: boolean) => void
  heading: Heading // of the list it is in
  children: React.ReactElement // the button
}) {
  const { deleteStep } = useDeleteStep()
  const { leaveRow, onCloseAutoFocus } = useLeaveRow(heading)
  return (
    <FormPopover<Typed>
      isOpen={isOpen}
      onOpen={onOpen}
      onCloseAutoFocus={onCloseAutoFocus}
      trigger={children}
    >
      {form => (
        <Form
          {...form}
          event={event}
          venue={venue}
          onDelete={() => {
            leaveRow()
            form.close()
            deleteStep(event.id, name)
          }}
        />
      )}
    </FormPopover>
  )
}

function Form({
  draft,
  keep,
  close,
  event,
  venue,
  onDelete,
}: FormOf<Typed> & {
  event: SubmissionEvent
  venue: VenueKind
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const save = useChangeSubmissionEvent()
  const { date, decision } = event
  const kind = decidedBy(event.what)
  const asked = ASKS[event.what]
  // Sent back as it is when only the rest changes: null takes it off.
  const was = asked ? momentIn(event.detail) : null
  const typed = draft ?? { date, decision, dueAt: was }
  const set = (to: Partial<Typed>) => keep({ ...typed, ...to })
  // A journal's reviews need not ask for a reply.
  const hasDue =
    asked !== undefined &&
    (was !== null || asked !== 'Reply' || venue === 'Conference')
  const { dueAt } = typed
  const submit = () => {
    if (dueAt === 'incomplete') return
    const to = { ...typed, dueAt, decision: typed.decision.trim() }
    if (to.date === date && to.decision === decision && dueAt === was)
      return close()
    save.mutate({ id: event.id, ...to }, { onSuccess: close })
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={e => {
        e.preventDefault()
        e.stopPropagation()
        submit()
      }}
    >
      {kind && (
        <DecisionWords
          autoFocus
          kind={kind}
          value={typed.decision}
          onChange={to => set({ decision: to })}
        />
      )}
      <PropertyRow label={t('submissions.paper.on')}>
        <PastDay
          value={typed.date}
          onChange={to => set({ date: to })}
          className="h-8 w-40"
        />
        <FieldNote id="step-problem" className="pt-1 empty:hidden">
          {save.error && errorText(save.error)}
        </FieldNote>
      </PropertyRow>
      {hasDue && (
        <div className="grid gap-1.5">
          <span className="text-ui text-muted-foreground">
            {kindName(asked, venue, t)}
          </span>
          <DueField
            value={typeof dueAt === 'number' ? dueAt : null}
            onChange={to => set({ dueAt: to })}
          />
        </div>
      )}
      <div className="flex justify-between">
        <DeleteButton onClick={onDelete} />
        <Button
          type="submit"
          size="sm"
          loading={save.isPending}
          whyDisabled={
            dueAt === 'incomplete' ? t('submissions.due.needed') : undefined
          }
        >
          {t('submissions.paper.save')}
        </Button>
      </div>
    </form>
  )
}
