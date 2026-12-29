/** The run that answers a point: picks one of the past runs. */
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FlaskConicalIcon } from 'lucide-react'
import { EVERY_RUN, usePastJobs } from '@/api/jobs'
import { runTitle } from '@/components/monitor/jobs/run-title'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

const MOST = 30 // the search finds the rest

export function RunPick({
  className,
  onPick,
}: {
  className: string
  onPick: (run: number) => void
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger className={className}>
        <FlaskConicalIcon className="size-3.5" />
        {t('submissions.point.addRun')}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-0">
        <Runs
          onPick={run => {
            onPick(run)
            setIsOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

function Runs({ onPick }: { onPick: (run: number) => void }) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const search = useDeferredValue(typed.trim())
  const { data } = usePastJobs({ ...EVERY_RUN, search }, MOST)
  return (
    <Command shouldFilter={false}>
      <CommandInput
        value={typed}
        onValueChange={setTyped}
        placeholder={t('submissions.point.findRun')}
      />
      <CommandList>
        {data && (
          <CommandEmpty>
            {t(
              search === ''
                ? 'submissions.point.noRuns'
                : 'submissions.point.noRunFound'
            )}
          </CommandEmpty>
        )}
        <CommandGroup>
          {data?.map(run => (
            <CommandItem
              key={run.id}
              value={String(run.id)}
              onSelect={() => onPick(run.id)}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{runTitle(run, t)}</span>
                {run.result !== '' && (
                  <span className="truncate text-xs text-muted-foreground">
                    {run.result}
                  </span>
                )}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
