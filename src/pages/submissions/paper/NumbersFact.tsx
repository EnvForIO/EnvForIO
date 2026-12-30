/**
 * Numbers on the page that a click changes: a score, "3 of 5". What was typed
 * counts on Enter and on a click outside, once all of it can be read; Escape
 * drops it.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FieldNote } from '@/components/FieldNote'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { isEnter } from '@/lib/keys'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { readNumber } from './numbers'

export interface NumberField {
  label: string
  value: number | null
}

export function NumbersFact({
  label,
  hint,
  fields,
  isCount = false,
  check,
  onSave,
  className,
  children,
}: {
  label: string // what a click changes
  hint?: string // more about it, in the tip
  fields: NumberField[]
  isCount?: boolean // whole numbers from 0
  /** What is wrong with these values together, in words; null: nothing. */
  check?: (values: (number | null)[]) => string | null
  onSave: (values: (number | null)[]) => void
  className?: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const noteId = useId()
  const [texts, setTexts] = useState<string[] | null>(null) // null: closed
  const [isWrong, setIsWrong] = useState(false)
  const read = texts?.map(text => readNumber(text, isCount))
  const known = read?.flatMap(value => (value === undefined ? [] : [value]))
  const isRead = known?.length === read?.length
  const conflict = isRead && known ? (check?.(known) ?? null) : null

  /** False: something in it is no number, or they do not go together. */
  const keep = (): boolean => {
    if (!known) return true
    if (!isRead || conflict !== null) return false
    if (known.some((value, i) => value !== fields[i]?.value)) onSave(known)
    setTexts(null)
    return true
  }
  const open = () => {
    setIsWrong(false)
    setTexts(fields.map(f => (f.value === null ? '' : String(f.value))))
  }

  return (
    <Popover
      open={texts !== null}
      onOpenChange={to => {
        if (to) open()
        else setIsWrong(!keep())
      }}
    >
      <PopoverTrigger
        aria-label={label}
        {...tip(hint ?? label)}
        className={cn(
          '-mx-1 rounded-sm px-1 tabular-nums hover:bg-accent data-[state=open]:bg-accent',
          className
        )}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto p-3"
        onEscapeKeyDown={e => {
          e.preventDefault()
          setTexts(null)
        }}
      >
        <div className="flex items-end gap-2">
          {fields.map((field, i) => (
            <label
              key={field.label}
              className="flex w-min min-w-24 flex-col gap-1 text-xs text-muted-foreground"
            >
              {field.label}
              <Input
                autoFocus={i === 0}
                inputMode="decimal"
                value={texts?.[i] ?? ''}
                onFocus={e => e.currentTarget.select()}
                onChange={e => {
                  setIsWrong(false)
                  setTexts(
                    now =>
                      now?.map((x, at) => (at === i ? e.target.value : x)) ??
                      null
                  )
                }}
                onKeyDown={e => {
                  if (!isEnter(e)) return
                  e.preventDefault()
                  setIsWrong(!keep())
                }}
                aria-invalid={
                  (isWrong && (conflict !== null || read?.[i] === undefined)) ||
                  undefined
                }
                aria-describedby={noteId}
                className="h-8 text-foreground"
              />
            </label>
          ))}
        </div>
        <FieldNote id={noteId} className="empty:hidden">
          {isWrong &&
            (conflict ??
              t(
                isCount
                  ? 'submissions.paper.badCount'
                  : 'submissions.paper.badNumber'
              ))}
        </FieldNote>
      </PopoverContent>
    </Popover>
  )
}
