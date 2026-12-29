/** When the venue decides: one day, or from one to another. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveFact } from '@/api/submission-edits'
import { Button } from '@/components/ui/button'
import { dayRange, parseDate } from '@/lib/day-label'
import { readDay } from '@/lib/read-day'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { shortDate } from '@/pages/tasks/dates'
import { dayTyped } from '../due'
import { DATE_FACT } from './decided'
import { DayField } from './DayField'
import { FormPopover, type FormOf } from './FormPopover'

interface Typed {
  from: string
  to: string
}

export function ExpectedDecision({
  submission: s,
  today,
  onSave,
}: {
  submission: Submission
  today: string
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const { decisionFrom: from, decisionTo: to } = s
  const text = !from
    ? t('submissions.paper.setDate')
    : to && to !== from
      ? dayRange(parseDate(from), parseDate(to), parseDate(today))
      : shortDate(from, today)

  return (
    <FormPopover<Typed>
      isOpen={isOpen}
      onOpen={setIsOpen}
      className="w-72"
      trigger={
        <button
          type="button"
          aria-label={t('submissions.paper.changeDecision')}
          className={cn(DATE_FACT, !from && 'text-primary')}
        >
          {text}
        </button>
      }
    >
      {form => (
        <Form
          {...form}
          first={{
            from: from ? dayTyped(from, today) : '',
            to: to ? dayTyped(to, today) : '',
          }}
          today={today}
          onSave={onSave}
        />
      )}
    </FormPopover>
  )
}

function Form({
  draft,
  keep,
  close,
  first,
  today,
  onSave,
}: FormOf<Typed> & { first: Typed; today: string; onSave: SaveFact }) {
  const { t } = useTranslation()
  const [isAsked, setIsAsked] = useState(false)
  const typed = draft ?? first
  const submit = () => {
    const texts = [typed.from, typed.to].filter(text => text.trim() !== '')
    const days = texts.flatMap(text => readDay(text, today) ?? [])
    if (days.length < texts.length) return setIsAsked(true)
    // The later day is the end, in whatever order they were typed.
    const [from = null, to = null] = days.sort()
    void onSave({ decisionOn: [from, to === from ? null : to] })
    close()
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={e => {
        e.preventDefault()
        e.stopPropagation()
        submit()
      }}
    >
      <DayField
        autoFocus
        label={t('submissions.paper.from')}
        text={typed.from}
        today={today}
        isAsked={isAsked}
        onChange={from => keep({ ...typed, from })}
      />
      <DayField
        label={t('submissions.paper.toOptional')}
        text={typed.to}
        today={today}
        isAsked={isAsked}
        onChange={to => keep({ ...typed, to })}
      />
      <Button type="submit" size="sm" className="self-end">
        {t('submissions.paper.save')}
      </Button>
    </form>
  )
}
