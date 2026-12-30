/**
 * All dates of a submission on one line down the page (`timeline.ts`): what
 * has been is filled, by round once there are several; what is to come is a
 * ring and always there, with "Set date" while nobody has said when. The last
 * line adds a date of the user's own. With three rounds or more the finished
 * ones are a line each until they are opened. Which are open is known by their
 * steps: the numbers of the rounds change when a step is deleted.
 */
import { inRow } from '@/i18n/words'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon } from 'lucide-react'
import type { SaveFact } from '@/api/submission-edits'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { dayRange, parseDate } from '@/lib/day-label'
import type { Submission, SubmissionEvent } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { shortDate } from '@/pages/tasks/dates'
import { roundNames, roundText } from '../words'
import { DateForm, type TypedDate } from './DateForm'
import { FormPopover } from './FormPopover'
import { OpenDate } from './OpenDate'
import { PastDate } from './PastDate'
import { TIMELINE } from './use-steady'
import { timelineOf, type PastRound } from './timeline'

const FOLDS_FROM = 3 // rounds
const WIDE = 420 // px, the form that adds a date with its margins

const stepsOf = ({ rows }: PastRound) =>
  rows.flatMap(row =>
    'event' in row
      ? `step ${row.event.id}`
      : row.is === 'own'
        ? `own ${row.date.id}`
        : []
  )

export function Dates({
  submission: s,
  events,
  onSave,
}: {
  submission: Submission
  events: SubmissionEvent[]
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const { rounds, open } = timelineOf(s, events)
  const { names } = roundNames(s.kind, t, s.round)
  const lastStep = Math.max(
    0,
    ...events.filter(e => e.what !== 'NoChange').map(e => e.id)
  )
  const isFolded = (round: PastRound) =>
    rounds.length >= FOLDS_FROM &&
    round.round !== rounds.at(-1)?.round &&
    !stepsOf(round).some(step => unfolded.has(step))
  const toggle = (round: PastRound) => {
    const steps = stepsOf(round)
    setUnfolded(
      new Set(
        isFolded(round)
          ? [...unfolded, ...steps]
          : [...unfolded].filter(step => !steps.includes(step))
      )
    )
  }

  return (
    <section aria-labelledby="submission-dates" {...{ [TIMELINE]: true }}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 id="submission-dates" tabIndex={-1} className="outline-none">
          {t('submissions.paper.dates')}
        </h3>
        {(s.kind === 'Journal' || s.round > 0) && (
          <RoundFact submission={s} onSave={onSave} />
        )}
      </div>
      {rounds.map(round => {
        const isLast = round === rounds.at(-1)
        const canFold = rounds.length >= FOLDS_FROM && !isLast
        return (
          <div key={round.round}>
            {rounds.length > 1 && (
              <RoundHead
                round={round}
                meaning={names[round.round]}
                isFolded={isFolded(round)}
                onToggle={canFold ? () => toggle(round) : undefined}
              />
            )}
            {(!isFolded(round) || isLast) && (
              <ol className="dates-line">
                {!isFolded(round) &&
                  round.rows.map((row, i) => (
                    <PastDate
                      key={`${row.is} ${'event' in row ? row.event.id : 'date' in row ? row.date.id : i}`}
                      submission={s}
                      row={row}
                      lastStep={lastStep}
                      onSave={onSave}
                    />
                  ))}
                {isLast &&
                  open.map(row => (
                    <OpenDate
                      key={`${row.is} ${'what' in row ? row.what : 'date' in row ? row.date.id : ''}`}
                      submission={s}
                      row={row}
                      onSave={onSave}
                    />
                  ))}
              </ol>
            )}
          </div>
        )
      })}
      <AddDate submission={s} />
    </section>
  )
}

/** "First round", "R1"; folded with what was decided and from when to when. */
function RoundHead({
  round: { round, rows },
  meaning,
  isFolded,
  onToggle,
}: {
  round: PastRound
  meaning: string | undefined // "R2, second revision", in the tip
  isFolded: boolean
  onToggle?: () => void
}) {
  const { t } = useTranslation()
  const today = useToday()
  const name =
    round === 0
      ? t('submissions.paper.firstRound')
      : t('submissions.paper.roundIs', { round })
  if (!onToggle)
    return (
      <p className="pt-2 text-xs/6 font-medium text-muted-foreground">
        <span {...tip(meaning)}>{name}</span>
      </p>
    )
  const [first] = rows
  const last = rows.at(-1)
  const words = rows.flatMap(row =>
    row.is === 'news' && row.event.decision !== '' ? row.event.decision : []
  )
  return (
    <button
      type="button"
      aria-expanded={!isFolded}
      onClick={onToggle}
      {...tip(meaning)}
      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-1 text-start hover:bg-accent"
    >
      <span className="flex shrink-0 items-center gap-1 text-xs/6 font-medium text-muted-foreground">
        {name}
        <ChevronDownIcon
          className={cn('size-3.5', !isFolded && 'rotate-180')}
        />
      </span>
      {isFolded && (
        <>
          <span className="min-w-0 flex-1 truncate text-ui">
            {inRow(...words)}
          </span>
          {first && last && today && (
            <span className="shrink-0 text-ui text-muted-foreground tabular-nums">
              {first.day === last.day
                ? shortDate(first.day, today)
                : dayRange(
                    parseDate(first.day),
                    parseDate(last.day),
                    parseDate(today)
                  )}
            </span>
          )}
        </>
      )}
    </button>
  )
}

/** Which round it is in: for a paper that was entered in the middle. */
function RoundFact({
  submission: s,
  onSave,
}: {
  submission: Submission
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const { label, names } = roundNames(s.kind, t, s.round)
  return (
    <Select
      value={String(s.round)}
      onValueChange={to => void onSave({ round: Number(to) })}
    >
      <SelectTrigger
        aria-label={label}
        {...tip(roundText(s, t) ?? label)}
        className="-me-1 h-6! bg-transparent px-1 py-0 text-xs text-muted-foreground hover:bg-accent [&>svg]:hidden"
      >
        {s.round === 0
          ? t('submissions.paper.firstRound')
          : t('submissions.paper.inRound', { round: s.round })}
      </SelectTrigger>
      <SelectContent align="end">
        {names.map((name, n) => (
          <SelectItem key={name} value={String(n)}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function AddDate({ submission }: { submission: Submission }) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const [isBeside, setIsBeside] = useState(false)
  const open = (to: boolean) => {
    const column = document.getElementById('submission-dates')?.parentElement
    const end = column?.getBoundingClientRect().right ?? innerWidth
    if (to) setIsBeside(innerWidth - end > WIDE)
    setIsOpen(to)
  }
  return (
    <FormPopover<TypedDate>
      isOpen={isOpen}
      onOpen={open}
      // Beside the dates, not over them, where there is room.
      isBeside={isBeside}
      side="right"
      align="end"
      sideOffset={16}
      className="w-96"
      trigger={
        <Button size="sm" variant="ghost" className="-ms-2.5 mt-1">
          <PlusIcon />
          {t('submissions.paper.date.addOne')}
        </Button>
      }
    >
      {form => <DateForm {...form} submission={submission} date={null} />}
    </FormPopover>
  )
}
