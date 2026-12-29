/**
 * Until when: one line that takes "Dec 30 04:00" and "Dec 30 04:00 AoE", with
 * a calendar for the day and a switch for whose time it is; under it what was
 * read, in both times. Empty means that it is not known. What cannot be read
 * is never taken for that: it is reported as 'incomplete', and whoever saves
 * has to wait.
 */
import { useEffect, useEffectEvent, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarIcon } from 'lucide-react'
import { useToday } from '@/api/tasks'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { formatDate, fullDay, fullMoment, parseDate } from '@/lib/day-label'
import {
  aoeText,
  dayTyped,
  dueText,
  dueTyped,
  exampleDay,
  momentOf,
  readDue,
  type Zone,
} from './due'

/** Unix ms; null: not known; 'incomplete': typed, but no date yet. */
export type Due = number | null | 'incomplete'

/** What a date of the user's own is: a day, and its moment once an hour was
 *  typed. */
export interface DayOrDue {
  day: string // 'YYYY-MM-DD', in the user's time
  dueAt: number | null
}

const AOE = /[\s,]*\baoe\b\s*$/i

export function DueField({
  value,
  day: firstDay,
  onChange,
  onRead,
  isPast = false,
  autoFocus,
}: {
  value: number | null // to begin with
  day?: string // to begin with, where only the day is known
  onChange?: (due: Due) => void
  /** For a date that may be a day without an hour; null: none, or not read. */
  onRead?: (date: DayOrDue | null) => void
  /** It has been: a day without a year is the last one, not the next. */
  isPast?: boolean
  autoFocus?: boolean
}) {
  const { t } = useTranslation()
  const noteId = useId()
  const today = useToday() ?? formatDate(new Date())
  const [text, setText] = useState(() =>
    value !== null
      ? dueTyped(value, today)
      : firstDay === undefined
        ? ''
        : dayTyped(firstDay, today)
  )
  const [zone, setZone] = useState<Zone>('mine')
  // What was there to begin with means its own day, whatever `isPast` says.
  const [isTyped, setIsTyped] = useState(false)
  const [isLeft, setIsLeft] = useState(false) // only then it can be wrong

  const read = (typed: string, isNew = true) =>
    readDue(typed, today, isPast && isNew)
  const dueOf = (typed: string, of: Zone, isNew = true): Due => {
    if (typed.trim() === '') return null
    const due = read(typed, isNew)
    return due ? momentOf(due, of) : 'incomplete'
  }
  /** AoE says when the day ends, so it is a moment too. */
  const isDayAlone = (typed: string, of: Zone) =>
    onRead !== undefined && of === 'mine' && read(typed)?.hasTime === false
  const dateOf = (moment: number, typed: string, of: Zone): DayOrDue => ({
    day: formatDate(new Date(moment)),
    dueAt: isDayAlone(typed, of) ? null : moment,
  })
  const due = dueOf(text, zone, isTyped)
  // "Already done" can be ticked after the day was typed.
  const readAgain = useEffectEvent(() => {
    if (isTyped)
      onRead?.(typeof due === 'number' ? dateOf(due, text, zone) : null)
  })
  useEffect(() => readAgain(), [isPast])
  const set = (typed: string, of: Zone) => {
    // "AoE" at the end turns the switch and goes: the switch says it.
    const isAoe = AOE.test(typed) && dueOf(typed, 'aoe') !== 'incomplete'
    const nextText = isAoe ? typed.replace(AOE, '') : typed
    const nextZone = isAoe ? 'aoe' : of
    setIsTyped(true)
    setText(nextText)
    setZone(nextZone)
    const next = dueOf(nextText, nextZone)
    onChange?.(next)
    onRead?.(typeof next === 'number' ? dateOf(next, nextText, nextZone) : null)
  }
  const pickDay = (day: Date | undefined) => {
    if (!day) return set('', zone)
    const typed = read(text, isTyped)
    if (onRead && !typed?.hasTime)
      return set(dayTyped(formatDate(day), today), zone)
    const time = typed?.time ?? '23:59'
    const picked = { day: formatDate(day), time }
    set(dueTyped(momentOf(picked, 'mine'), today), zone)
  }
  const example = exampleDay(today)
  const isWrong = isLeft && due === 'incomplete'
  const day = read(text, isTyped)?.day

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="relative w-full">
        <Input
          autoFocus={autoFocus}
          value={text}
          onChange={e => {
            setIsLeft(false)
            set(e.target.value, zone)
          }}
          onBlur={() => setIsLeft(true)}
          onKeyDown={e => e.key === 'Enter' && setIsLeft(true)}
          placeholder={t('submissions.due.example', { day: example })}
          aria-label={t('submissions.due.label')}
          aria-invalid={isWrong || undefined}
          aria-describedby={noteId}
          className="pe-10 tabular-nums"
        />
        <DatePicker
          value={day === undefined ? undefined : parseDate(day)}
          onChange={pickDay}
        >
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t('submissions.due.pickDay')}
            title={t('submissions.due.pickDay')}
            className="absolute end-0.5 top-0.5 text-muted-foreground"
          >
            <CalendarIcon />
          </Button>
        </DatePicker>
      </div>
      <Segmented
        value={zone}
        label={t('submissions.due.zone')}
        options={[
          { value: 'mine', label: t('submissions.due.zone.mine') },
          { value: 'aoe', label: t('submissions.due.zone.aoe') },
        ]}
        onChange={to => set(text, to)}
      />
      <FieldNote id={noteId} isWrong={isWrong} className="min-h-5 tabular-nums">
        {typeof due === 'number'
          ? isDayAlone(text, zone)
            ? t('submissions.due.dayIs', { day: fullDay(new Date(due)) })
            : t('submissions.due.is', {
                mine: isPast ? fullMoment(due) : dueText(due),
                aoe: aoeText(due),
              })
          : text.trim() !== '' &&
            t(
              isWrong
                ? 'submissions.due.unread'
                : onRead
                  ? 'submissions.due.dayHint'
                  : 'submissions.due.hint',
              {
                day: example,
              }
            )}
      </FieldNote>
    </div>
  )
}
