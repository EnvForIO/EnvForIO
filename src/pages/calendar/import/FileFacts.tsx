/**
 * What is in a calendar file, in a sentence: how many events and from when
 * to when; then the next few, and what could not be read and why.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { dayRange, daysBetween, monthDay } from '@/lib/day-label'
import type { IcsPreview } from '@/lib/tauri-bindings'
import { dayText, placeLabel, spanLabel } from '../events'
import { inRow, named } from '@/i18n/words'

const NEXT = 3 // rows

/** "from Dec 28 to Jan 8": dates, as words and weekdays make no range. */
function when(firstMs: number, lastMs: number | null, t: TFunction): string {
  const now = new Date()
  const first = new Date(firstMs)
  if (lastMs === null) return t('import.fromOn', { from: monthDay(first) })
  // It ends at the midnight after its last day.
  const last = new Date(Math.max(firstMs, lastMs - 1))
  return daysBetween(first, last) === 0
    ? t('import.on', { day: monthDay(first) })
    : t('import.fromTo', { range: dayRange(first, last, now) })
}

function sentence(preview: IcsPreview, t: TFunction): string {
  const { events, repeating, firstMs, lastMs } = preview
  const todos = preview.items.filter(item => item.isTodo).length
  const parts = [
    events > 0 && t('import.events', { count: events }),
    todos > 0 && t('import.todos', { count: todos }),
    repeating > 0 && t('import.repeating', { count: repeating }),
    firstMs !== null && when(firstMs, lastMs, t),
  ]
  return inRow(...parts) || t('import.nothing')
}

export function FileFacts({
  preview,
  hasNext,
}: {
  preview: IcsPreview
  hasNext: boolean
}) {
  const { t } = useTranslation()
  const next = preview.items.filter(item => !item.isTodo).slice(0, NEXT)
  return (
    <div className="flex flex-col gap-3 text-ui">
      <p>{sentence(preview, t)}</p>
      {hasNext && next.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs">
          {next.map(({ key, title, startMs, endMs, allDay, location }) => {
            const start = startMs ?? 0
            const span = { startMs: start, endMs: endMs ?? start, allDay }
            return (
              <li key={key} className="flex gap-3">
                <span className="w-24 shrink-0 text-muted-foreground">
                  {dayText(start)}
                </span>
                <span className="w-24 shrink-0 text-muted-foreground tabular-nums">
                  {spanLabel(span) || t('events.allDay')}
                </span>
                <span className="min-w-0 truncate">{title}</span>
                <span className="ms-auto max-w-32 shrink-0 truncate text-muted-foreground">
                  {placeLabel(location)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {preview.problems.length > 0 && <Problems problems={preview.problems} />}
    </div>
  )
}

function Problems({ problems }: { problems: IcsPreview['problems'] }) {
  const { t } = useTranslation()
  // A few are told at once; many are one line until asked for.
  const [isOpen, setIsOpen] = useState(problems.length <= 3)
  const Arrow = isOpen ? ChevronDownIcon : ChevronRightIcon
  return (
    <div className="flex flex-col gap-1 text-xs">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 self-start rounded-sm text-soon"
      >
        <Arrow className="size-3" />
        {t('import.problems', { count: problems.length })}
      </button>
      {isOpen && (
        <ul className="flex max-h-28 flex-col gap-0.5 overflow-y-auto ps-4 text-muted-foreground">
          {problems.map(({ kind, title, detail }, i) => (
            <li key={i} className="break-words">
              {title && (
                <span className="text-foreground">{named(title, '')}</span>
              )}
              {t(`import.problem.${kind}`, { detail })}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
