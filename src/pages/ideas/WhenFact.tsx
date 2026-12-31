/**
 * Where an idea is to go and by when, as words in its line of facts. A click
 * opens the venue and the deadline. When the venue is a conference on
 * ccfddl's list its next round is below, with "Plan submission", which opens
 * the new-project dialog for that round, linked to this idea.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useConferences } from '@/api/conferences'
import { useSaveIdea } from '@/api/ideas'
import { useToday } from '@/api/tasks'
import { PropertyNote, PropertyRow } from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useDraft } from '@/hooks/use-draft'
import { useNow } from '@/hooks/useNow'
import { isEnter } from '@/lib/keys'
import type { Conference, Idea } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import {
  countdown,
  findVenue,
  nextRound,
  urgency,
  URGENCY_COLOR,
  when,
  type Round,
} from '@/pages/conferences/deadline'
import { ProjectDialog } from '@/pages/projects/ProjectDialog'
import { formatDate, parseDate } from '@/pages/tasks/dates'
import { FACT, WHEN_CLASS, type FactProps } from './fact'
import { whenOf } from './idea-facts'
import { inRow } from '@/i18n/words'

interface Planned {
  conference: Conference
  round: Round
}

export function WhenFact({ idea, isAsked, onLeave }: FactProps) {
  const { t } = useTranslation()
  const today = useToday()
  const now = useNow()
  const { data } = useConferences()
  const conferences = data?.conferences ?? []
  const [open, setOpen] = useState(isAsked)
  const [planning, setPlanning] = useState<Planned | null>(null)
  if (!today) return null
  const shown = whenOf(idea, { today, now, conferences }, t)
  if (!shown && !isAsked && !open && !planning) return null
  const close = () => {
    setOpen(false)
    onLeave()
  }

  return (
    <>
      <Popover open={open} onOpenChange={to => (to ? setOpen(true) : close())}>
        <PopoverTrigger
          className={cn(
            FACT,
            'tabular-nums',
            shown?.urgency && WHEN_CLASS[shown.urgency]
          )}
        >
          {shown?.text ?? t('ideas.when')}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-88 p-3">
          <Fields
            idea={idea}
            now={now}
            conferences={conferences}
            onClose={close}
            onPlan={planned => {
              // First: the dialog must not go with the popover.
              setPlanning(planned)
              close()
            }}
          />
        </PopoverContent>
      </Popover>
      {planning && (
        <ProjectDialog
          open
          onOpenChange={to => !to && setPlanning(null)}
          fromIdea={{ picked: planning, ideaId: idea.id }}
        />
      )}
    </>
  )
}

function Fields({
  idea,
  now,
  conferences,
  onClose,
  onPlan,
}: {
  idea: Idea
  now: number
  conferences: Conference[]
  onClose: () => void
  onPlan: (planned: Planned) => void
}) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  const venue = useDraft(idea.venue, text => save({ venue: text }))
  // While it is typed, so that a known name shows its round at once.
  const conference = findVenue(conferences, venue.value)
  const round = conference && nextRound(conference, now)
  const isPlanned =
    round?.edition.projectId != null &&
    round.edition.projectId === idea.projectId

  return (
    <>
      <PropertyRow label={t('ideas.venue')}>
        <Input
          autoFocus
          value={venue.value}
          onChange={e => venue.change(e.target.value)}
          onBlur={venue.commit}
          onKeyDown={e => {
            if (!isEnter(e)) return
            venue.commit()
            onClose()
          }}
          placeholder={t('ideas.venuePlaceholder')}
          aria-label={t('ideas.venue')}
          className={QUIET_CONTROL}
        />
      </PropertyRow>
      <PropertyRow label={t('ideas.deadline')}>
        <DatePicker
          value={idea.deadline ? parseDate(idea.deadline) : undefined}
          onChange={d => void save({ deadline: d ? formatDate(d) : null })}
          placeholder={t('ideas.addDeadline')}
          className={cn(
            QUIET_CONTROL,
            'w-fit',
            !idea.deadline && 'text-muted-foreground'
          )}
        />
      </PropertyRow>
      {conference && round && (
        <div className="mt-1 flex flex-col items-start gap-2 ps-22">
          <PropertyNote>
            <span>
              {inRow(
                `${conference.title} ${round.edition.year}`,
                `${t('conferences.paper')} ${when(round.at, now)}`
              )}
            </span>
            <span
              className="font-medium tabular-nums"
              style={{ color: URGENCY_COLOR[urgency(round.at - now)] }}
            >
              {countdown(round.at - now)}
            </span>
          </PropertyNote>
          {!isPlanned && (
            <Button
              size="sm"
              variant="outline"
              className="ms-2"
              onClick={() => onPlan({ conference, round })}
            >
              {t('conferences.plan')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
