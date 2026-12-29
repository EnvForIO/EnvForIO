/** Until when something has to be sent, as text or a button to click. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { formatDate, fullMoment, parseDate } from '@/lib/day-label'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { aoeText, dueText } from '../due'
import { DueField, type Due } from '../DueField'
import { DATE_FACT } from './decided'
import { FormPopover } from './FormPopover'

export function DueFact({
  dueAt,
  label,
  className,
  children,
  onSave,
}: {
  dueAt: number | null
  label: string
  className?: string
  children?: React.ReactElement // the button, instead of the date as text
  onSave: (dueAt: number | null) => void
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <FormPopover<Due>
      isOpen={isOpen}
      onOpen={setIsOpen}
      trigger={
        children ?? (
          <button
            type="button"
            aria-label={label}
            {...tip(
              dueAt === null
                ? undefined
                : t('submissions.paper.dueTip', {
                    own: fullMoment(dueAt),
                    aoe: aoeText(dueAt),
                  })
            )}
            className={cn(
              DATE_FACT,
              dueAt === null && 'text-primary',
              className
            )}
          >
            {dueAt === null ? t('submissions.paper.setDate') : dueText(dueAt)}
          </button>
        )
      }
    >
      {({ draft, keep, close }) => (
        <Form
          dueAt={dueAt}
          due={draft ?? dueAt}
          // Emptied is not taken off: that is a button of its own.
          onChange={due => keep(due ?? 'incomplete')}
          onKeep={to => {
            close()
            if (to !== dueAt) onSave(to)
          }}
        />
      )}
    </FormPopover>
  )
}

function Form({
  dueAt,
  due,
  onChange,
  onKeep,
}: {
  dueAt: number | null
  due: Due
  onChange: (due: Due) => void
  onKeep: (dueAt: number | null) => void
}) {
  const { t } = useTranslation()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={e => {
        e.preventDefault()
        e.stopPropagation()
        if (typeof due === 'number') onKeep(due)
      }}
    >
      <DueField
        autoFocus
        value={typeof due === 'number' ? due : null}
        onChange={onChange}
      />
      <div className="flex justify-end gap-2">
        {dueAt !== null && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="me-auto -ms-3"
            onClick={() => onKeep(null)}
          >
            {t('submissions.paper.noDate')}
          </Button>
        )}
        <Button
          type="submit"
          size="sm"
          whyDisabled={
            typeof due === 'number' ? undefined : t('submissions.due.needed')
          }
        >
          {t('submissions.paper.keepDate')}
        </Button>
      </div>
    </form>
  )
}

/** A day alone, as text that a click changes. */
export function DayFact({
  day,
  label,
  placeholder,
  className,
  past,
  onSave,
}: {
  day: string | null
  label: string
  placeholder: string
  className?: string
  past?: boolean // it has been: "mar 3" is the last one
  onSave: (day: string | null) => void
}) {
  return (
    <span role="group" aria-label={label}>
      <DatePicker
        past={past}
        value={day === null ? undefined : parseDate(day)}
        onChange={d => onSave(d ? formatDate(d) : null)}
        placeholder={placeholder}
        className={cn(
          QUIET_CONTROL,
          '-me-2 h-6 w-fit! gap-1 [&>svg]:hidden',
          day === null ? 'text-primary' : 'text-muted-foreground',
          className
        )}
      />
    </span>
  )
}
