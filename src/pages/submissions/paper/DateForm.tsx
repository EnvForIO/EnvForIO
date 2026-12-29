/**
 * A date of the user's own: what it is called, its day with the hour if there
 * is one, and whether that has been. For one of what a venue asks for, the
 * name is that of its kind and stays; it is done by noting that it was sent.
 */
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { useToday } from '@/api/tasks'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { dateName } from '../dates'
import { DueField, type DayOrDue } from '../DueField'
import { PastDay } from '../list/PastDay'
import { suggestionOf, suggestionsFor, type Suggestion } from './date-names'
import { DeleteButton } from './DeleteButton'
import type { FormOf } from './FormPopover'
import type { Asked } from './timeline'
import { useSaveDate } from './use-save-date'

export interface TypedDate {
  name: string
  when: DayOrDue | null
  isDone: boolean
  doneOn: string | null
}

export function DateForm({
  draft,
  keep,
  close,
  submission: s,
  date,
  kind,
  onDelete,
}: FormOf<TypedDate> & {
  submission: Submission
  date: SubmissionDate | null // null: a new one
  kind?: Asked // of the new one, when that is clear
  onDelete?: () => void
}) {
  const { t } = useTranslation()
  const today = useToday()
  const id = useId()
  const dateBox = useRef<HTMLDivElement>(null)
  const { save, isPending } = useSaveDate(s, date)
  const [problem, setProblem] = useState<string | null>(null)
  const [isAsked, setIsAsked] = useState(false) // for what is missing
  const [hasNoDay, setHasNoDay] = useState(false)
  const typed: TypedDate = draft ?? {
    name: date?.name ?? '',
    when: date,
    isDone: date ? date.doneOn !== null : false,
    doneOn: date?.doneOn ?? null,
  }
  const { name, when, isDone } = typed
  const set = (to: Partial<TypedDate>) => keep({ ...typed, ...to })

  const fixed = kind ?? (date && date.kind !== 'Other' ? date.kind : null)
  const usual = suggestionsFor(s, t)
  // It was done when it was due, unless the user says otherwise.
  const done =
    typed.doneOn ??
    (when && today && when.day < today ? when.day : (today ?? null))
  const lacksName = fixed === null && name.trim() === ''

  const pick = (suggestion: Suggestion) => {
    set({ name: suggestion.label, isDone: suggestion.isPast })
    // The day is what is left to say.
    dateBox.current?.querySelector('input')?.focus()
  }
  const submit = async () => {
    setProblem(null)
    if (lacksName || when === null) {
      // Of a day that cannot be read the field itself says so.
      const field = dateBox.current?.querySelector('input')
      setHasNoDay(when === null && field?.value.trim() === '')
      return setIsAsked(true)
    }
    const usualOne = fixed === null ? suggestionOf(name, usual) : undefined
    const to = fixed ?? usualOne?.kind ?? 'Other'
    try {
      const why = await save(
        {
          kind: to,
          name: to === 'Other' ? name.trim() : (date?.name ?? ''),
          day: when.day,
          dueAt: when.dueAt,
          doneOn: isDone ? done : null,
        },
        !usualOne?.isPast
      )
      if (why !== null) return setProblem(why)
      close()
    } catch (error) {
      setProblem(errorText(error))
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={e => {
        e.preventDefault()
        e.stopPropagation()
        void submit()
      }}
    >
      {fixed === null ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-name`}>
            {t('submissions.paper.date.name')}
          </Label>
          <Input
            id={`${id}-name`}
            autoFocus={!date}
            value={name}
            onChange={e => set({ name: e.target.value })}
            aria-invalid={(isAsked && lacksName) || undefined}
            aria-describedby={`${id}-no-name`}
          />
          <FieldNote id={`${id}-no-name`} className="empty:hidden">
            {isAsked && lacksName && t('submissions.paper.date.needsName')}
          </FieldNote>
          {!date && (
            <div className="-mx-1 flex flex-wrap">
              {usual.map(suggestion => (
                <button
                  key={suggestion.label}
                  type="button"
                  aria-pressed={name === suggestion.label}
                  onClick={() => pick(suggestion)}
                  className={cn(
                    'h-7 rounded-md px-2 text-xs',
                    name === suggestion.label
                      ? 'bg-selected font-medium text-selected-text'
                      : 'text-primary hover:bg-accent'
                  )}
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-ui font-medium">
          {date
            ? dateName(date, s.kind, t)
            : dateName({ kind: fixed, name: '' }, s.kind, t)}
        </p>
      )}
      <div ref={dateBox} className="grid gap-1.5">
        {fixed === null && (
          <span aria-hidden="true" className="text-sm font-medium">
            {t('submissions.paper.date.date')}
          </span>
        )}
        <DueField
          autoFocus={fixed !== null}
          value={when?.dueAt ?? null}
          day={when?.day}
          isPast={isDone}
          onRead={to => set({ when: to })}
        />
        {/* In the place where the field says what it read. */}
        <FieldNote id={`${id}-no-day`} className="-mt-6.5 empty:hidden">
          {hasNoDay && when === null && t('submissions.paper.date.needsDay')}
        </FieldNote>
      </div>
      <div className="flex min-h-8 items-center gap-3">
        <label
          htmlFor={`${id}-done`}
          className="flex items-center gap-2 text-ui"
        >
          <Checkbox
            id={`${id}-done`}
            checked={isDone}
            onCheckedChange={to => set({ isDone: to === true })}
          />
          {t('submissions.paper.date.done')}
        </label>
        {isDone && (
          <PastDay
            value={done}
            onChange={day => set({ doneOn: day })}
            className="h-8 w-36"
          />
        )}
      </div>
      <FieldNote id={`${id}-problem`} className="empty:hidden">
        {problem}
      </FieldNote>
      <div className="flex justify-end gap-2">
        {onDelete && <DeleteButton onClick={onDelete} />}
        <Button type="submit" size="sm" loading={isPending}>
          {t(date ? 'submissions.paper.save' : 'submissions.paper.date.add')}
        </Button>
      </div>
    </form>
  )
}
