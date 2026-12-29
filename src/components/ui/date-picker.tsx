/**
 * A button that shows a day. It opens a field that takes a typed one ("fri",
 * "jan 15", "+3", see `lib/read-day.ts`), with the days picked most often
 * beside each other under it, and a calendar. Weeks start on Monday, as on
 * the Calendar page. "Today" is the planning day, which can start later than
 * midnight.
 *
 * What was typed counts on Enter, Tab and a click outside; Escape drops it.
 * `onChange` is called once at most each time it is open, and not at all for
 * the day that is set already.
 */
import * as React from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'

import { useToday } from '@/api/tasks'
import { FieldNote } from '@/components/FieldNote'
import {
  addDays,
  formatDate,
  fullDay,
  nextMonday,
  parseDate,
  shortDay,
} from '@/lib/day-label'
import { isEnter } from '@/lib/keys'
import { readDay, readPastDay } from '@/lib/read-day'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

const YEARS_AHEAD = 10 // enough for a grant or a thesis

interface DatePickerProps {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  className?: string
  /** For a day that has been: "oct 8" is the last one, none is to come, and
   *  the field cannot be emptied. */
  past?: boolean
  /** The button that opens it, instead of the field with the day. */
  children?: React.ReactNode
}

function DatePicker({
  value,
  onChange,
  placeholder,
  className,
  past = false,
  children,
}: DatePickerProps) {
  const { t } = useTranslation()
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState('')
  const [isWrong, setIsWrong] = React.useState(false)
  const [month, setMonth] = React.useState<Date | undefined>(value)
  const input = React.useRef<HTMLInputElement>(null)
  const noteId = React.useId()
  const planningDay = useToday()
  const today = planningDay ? parseDate(planningDay) : new Date()

  const readText = past ? readPastDay : readDay
  const typed = readText(text, planningDay)
  const read = typed === null ? undefined : parseDate(typed)

  const show = (first = '') => {
    setText('')
    setMonth(value ?? today)
    if (first) type(first)
    setOpen(true)
  }
  const type = (next: string) => {
    setText(next)
    setIsWrong(false)
    const day = readText(next, planningDay)
    if (day !== null) setMonth(parseDate(day))
  }
  const pick = (date: Date | undefined) => {
    setOpen(false)
    const same = (d: Date | undefined) => d && formatDate(d)
    if (same(date) !== same(value)) onChange?.(date)
  }
  /** What is typed counts, unless it cannot be read. */
  const leave = () => (read ? pick(read) : setOpen(false))

  const quick = [
    { label: t('tasks.today'), date: addDays(today, 0) },
    ...(past
      ? [
          { label: t('tasks.yesterday'), date: addDays(today, -1) },
          { label: t('date.weekAgo'), date: addDays(today, -7) },
        ]
      : [
          { label: t('tasks.tomorrow'), date: addDays(today, 1) },
          { label: t('tasks.nextMonday'), date: nextMonday(today) },
        ]),
  ]

  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (open || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.nativeEvent.isComposing || !/^[a-z0-9+]$/i.test(e.key)) return
    e.preventDefault()
    show(e.key)
  }

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (isEnter(e)) {
      e.preventDefault()
      if (read) pick(read)
      else if (text.trim() === '') setOpen(false)
      else setIsWrong(true)
    } else if (e.key === 'Tab' && read) {
      e.preventDefault()
      pick(read)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const grid = e.currentTarget.closest('[data-slot="popover-content"]')
      grid?.querySelector<HTMLElement>('td button[tabindex="0"]')?.focus()
    }
  }

  // Up from the first week leads back to the field, not to another month.
  const onGridKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowUp') return
    const week = (e.target as Element).closest('td')?.parentElement
    if (!week || week.previousElementSibling) return
    e.preventDefault()
    e.stopPropagation()
    input.current?.focus()
  }

  return (
    <Popover open={open} onOpenChange={next => (next ? show() : leave())}>
      <PopoverTrigger asChild onKeyDown={onTriggerKey}>
        {children ?? (
          <Button
            variant="ghost"
            title={value && fullDay(value)}
            // A field that is filled by choosing, so it looks like one.
            className={`w-full justify-between border border-transparent bg-field px-3 font-normal text-foreground ${className || ''}`}
          >
            {value
              ? shortDay(value, today)
              : (placeholder ?? t('tasks.pickDate'))}
            <ChevronDownIcon className="size-4" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        className="w-auto overflow-hidden p-0"
        align="start"
        collisionPadding={8}
        onOpenAutoFocus={e => {
          // Not selected, so that a character typed on the button stays.
          e.preventDefault()
          input.current?.focus()
          input.current?.setSelectionRange(text.length, text.length)
        }}
        onEscapeKeyDown={e => {
          // Only this one: not a dialog or a pane around it.
          e.preventDefault()
          if (!e.isComposing) setOpen(false)
        }}
        // A click in it is not one on the row around its button.
        onClick={e => e.stopPropagation()}
        onPointerDown={e => e.stopPropagation()}
        onKeyDown={e => {
          // Ctrl+K and its like still reach the window.
          if (!e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation()
        }}
      >
        <div className="border-b px-3 py-2">
          <input
            ref={input}
            value={text}
            onChange={e => type(e.target.value)}
            onKeyDown={onInputKey}
            placeholder={
              value
                ? shortDay(value, today)
                : t(past ? 'date.pastExample' : 'date.example')
            }
            aria-label={t('date.type')}
            aria-invalid={isWrong || undefined}
            aria-describedby={noteId}
            className="h-7 w-full bg-transparent text-ui outline-none placeholder:text-muted-foreground"
          />
          <FieldNote id={noteId} isWrong={isWrong}>
            {isWrong
              ? t(past ? 'date.notPast' : 'date.unreadable')
              : read && fullDay(read)}
          </FieldNote>
        </div>
        <div className="flex gap-1 px-2 pt-2">
          {quick.map(({ label, date }) => (
            <Button
              key={label}
              variant="ghost"
              size="sm"
              className="flex-1 px-2 text-xs"
              title={fullDay(date)}
              onClick={() => pick(date)}
            >
              {label}
            </Button>
          ))}
          {!past && (
            <Button
              variant="ghost"
              size="sm"
              className="flex-1 px-2 text-xs"
              disabled={!value}
              onClick={() => pick(undefined)}
            >
              {t('tasks.clearDate')}
            </Button>
          )}
        </div>
        <div onKeyDownCapture={onGridKey}>
          <Calendar
            mode="single"
            className="mx-auto"
            weekStartsOn={1}
            today={today}
            selected={read ?? value}
            month={month}
            onMonthChange={setMonth}
            captionLayout="dropdown"
            // Without it the year dropdown ends the calendar at this December.
            endMonth={
              past
                ? today
                : new Date(new Date().getFullYear() + YEARS_AHEAD, 11)
            }
            disabled={past ? { after: today } : undefined}
            // The day clicked: of the chosen one the first argument is empty.
            onSelect={(_, day) => pick(day)}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

export { DatePicker }
