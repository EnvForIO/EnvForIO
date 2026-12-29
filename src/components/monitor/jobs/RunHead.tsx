/**
 * The first line of a run of the user's, going on or ended, so that both
 * have the same columns: what it is called and where it ran, two times at
 * the right, then room for one icon. A click opens its machine. Pointing at
 * it shows, beside the name, the way to give it a title or to change it, in
 * a field below it. The code it was started from is beside the place, and
 * unfolds below as well.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PencilIcon } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { cn } from '@/lib/utils'
import { CodeFacts, CodeLine } from './RunCode'
import type { CodeOf } from './run-code'
import { RunText } from './RunText'

const ON_DEMAND =
  'relative opacity-0 group-hover/head:opacity-100 focus-visible:opacity-100'

export function RunHead({
  title,
  place,
  run,
  aim,
  ask,
  asked,
  onAim,
  onOpen,
  long,
  last,
  children,
}: {
  title: string
  place: string
  run: CodeOf
  aim: string // the title the user gave it
  ask: string // in the empty field
  asked?: string // the field's name for screen readers
  onAim?: (aim: string) => Promise<unknown> // without it: no title to give
  onOpen?: () => void
  long: string | null // how long it has run
  last: string // the second column
  children?: React.ReactNode // the icon at the end
}) {
  const { t } = useTranslation()
  const [writing, setWriting] = useState(false)
  const [showsCode, setShowsCode] = useState(false)
  const { code } = run

  return (
    <>
      <div
        className={cn(
          'group/head relative flex min-h-8 items-center gap-3 rounded-md px-2 py-1 text-sm tabular-nums',
          onOpen && 'hover:bg-accent'
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                // Laid over the whole line: all of it opens the machine.
                className="min-w-0 truncate text-start font-medium after:absolute after:inset-0"
              >
                {title}
              </button>
            ) : (
              <span className="min-w-0 truncate font-medium">{title}</span>
            )}
            {onAim &&
              !writing &&
              (aim === '' ? (
                <button
                  type="button"
                  onClick={() => setWriting(true)}
                  className={cn(
                    ON_DEMAND,
                    'shrink-0 rounded-sm text-xs text-primary hover:underline'
                  )}
                >
                  {t('monitor.runs.addAim')}
                </button>
              ) : (
                <IconButton
                  label={t('monitor.runs.changeAim')}
                  onClick={() => setWriting(true)}
                  className={cn(ON_DEMAND, 'text-muted-foreground')}
                >
                  <PencilIcon className="size-3.5" />
                </IconButton>
              ))}
          </div>
          <div className="flex min-w-0 flex-wrap gap-x-3 text-xs text-muted-foreground">
            <p className="max-w-full truncate">{place}</p>
            {code && (
              <CodeLine
                code={code}
                startedAt={run.startedAt}
                isOpen={showsCode}
                onToggle={() => setShowsCode(!showsCode)}
                className="relative" // above the button that covers the line
              />
            )}
          </div>
        </div>
        <span className="min-w-20 shrink-0 text-end">{long}</span>
        <span className="min-w-32 shrink-0 text-end text-xs text-muted-foreground">
          {last}
        </span>
        {/* Its place is kept, so the columns of all runs stay in line. */}
        <span className="relative flex w-5 shrink-0 justify-center">
          {children}
        </span>
      </div>
      {/* Below the name, so that it stays clear which run is named. */}
      {writing && onAim && (
        <div className="px-2 pt-0.5 pb-1.5" onBlur={() => setWriting(false)}>
          <RunText
            value={aim}
            placeholder={ask}
            label={asked}
            autoFocus
            onSave={onAim}
          />
        </div>
      )}
      {code && showsCode && (
        <CodeFacts
          code={code}
          startedAt={run.startedAt}
          commitBefore={run.commitBefore}
          className="px-2 pt-0.5 pb-2.5"
        />
      )}
    </>
  )
}
