/**
 * What can be said of a run besides words: whether it worked, and the idea
 * it was for. Each choice saves at once.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LightbulbIcon } from 'lucide-react'
import { useChangeJob, useJobIdeas } from '@/api/jobs'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { JobRecord, Outcome } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { OUTCOMES, OUTCOME_COLOR } from './outcome'
import { tip } from '@/lib/tip'

/** A choice as plain text, until it is pointed at. */
export const QUIET_BUTTON =
  'h-7 shrink-0 rounded-md px-2 text-xs text-primary hover:bg-accent'

/** Three words to pick from; then the one picked, which a click takes back. */
export function OutcomePicker({
  job,
  onPicked,
}: {
  job: JobRecord
  onPicked?: () => void
}) {
  const { t } = useTranslation()
  const change = useChangeJob()
  const pick = (outcome: Outcome | null) => {
    change.mutate({ id: job.id, change: { outcome } })
    onPicked?.()
  }
  const shown = job.outcome ? [job.outcome] : OUTCOMES
  return (
    <div
      role="group"
      aria-label={t('monitor.runs.outcomeLabel')}
      className="flex shrink-0"
    >
      {shown.map(outcome => (
        <button
          key={outcome}
          type="button"
          aria-pressed={job.outcome === outcome}
          {...tip(job.outcome ? t('monitor.runs.changeOutcome') : undefined)}
          onClick={() => pick(job.outcome === outcome ? null : outcome)}
          className={cn(
            QUIET_BUTTON,
            'flex items-center gap-1.5',
            job.outcome && 'text-foreground'
          )}
        >
          {job.outcome && (
            <span
              className="size-2 rounded-full"
              style={{ background: OUTCOME_COLOR[outcome] }}
            />
          )}
          {t(`monitor.runs.outcome.${outcome}`)}
        </button>
      ))}
    </div>
  )
}

export function IdeaPicker({
  job,
  onPicked,
  label,
}: {
  job: JobRecord
  onPicked?: () => void // also when nothing was picked
  label?: string // instead of the idea's name
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { data: ideas } = useJobIdeas(open)
  const change = useChangeJob()
  const openIdea = useUIStore(state => state.openIdea)
  const { idea: chosen } = job
  const pick = (idea: number | null) => {
    change.mutate({ id: job.id, change: { idea } })
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          QUIET_BUTTON,
          'flex min-w-0 shrink items-center gap-1.5',
          chosen && 'text-foreground'
        )}
      >
        {label ?? (
          <>
            <LightbulbIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              {chosen ? chosen.title : t('monitor.runs.connect')}
            </span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 p-0"
        onCloseAutoFocus={e => {
          if (!onPicked) return
          e.preventDefault()
          onPicked()
        }}
      >
        <Command>
          <CommandInput placeholder={t('monitor.runs.findIdea')} />
          <CommandList>
            {ideas && (
              <CommandEmpty>
                {ideas.length === 0
                  ? t('monitor.runs.noIdeas')
                  : t('monitor.runs.noIdeaFound')}
              </CommandEmpty>
            )}
            {chosen && (
              <>
                <CommandGroup>
                  <CommandItem onSelect={() => openIdea(chosen.id, 'log')}>
                    {t('monitor.runs.openIdea')}
                  </CommandItem>
                  <CommandItem onSelect={() => pick(null)}>
                    {t('monitor.runs.disconnect')}
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            <CommandGroup>
              {ideas
                ?.filter(idea => idea.id !== chosen?.id)
                .map(idea => (
                  <CommandItem
                    key={idea.id}
                    value={`${idea.title} ${idea.id}`} // titles can repeat
                    onSelect={() => pick(idea.id)}
                  >
                    <span className="truncate">{idea.title}</span>
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
