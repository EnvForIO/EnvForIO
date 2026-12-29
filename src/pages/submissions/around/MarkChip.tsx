/**
 * A date of a submission on a day of the calendar: a paper plane in the place
 * of a task's ring, and no fill. It cannot be dragged or ticked; a click opens
 * the page of the paper.
 */
import { SendIcon } from 'lucide-react'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import type { DueMark } from '@/pages/calendar/due'
import { useUIStore } from '@/store/ui-store'
import type { DayMark } from './marks'

const TONE: Record<DueMark, string> = {
  late: 'text-destructive',
  soon: 'text-soon',
  later: 'text-muted-foreground',
}

export function MarkChip({
  mark,
  isRoomy = false,
}: {
  mark: DayMark
  isRoomy?: boolean // two lines, as a task
}) {
  const openSubmission = useUIStore(state => state.openSubmission)
  return (
    <button
      type="button"
      {...tip(mark.tip)}
      onClick={() => openSubmission(mark.id)}
      onDoubleClick={e => e.stopPropagation()}
      className={cn(
        'flex w-full shrink-0 gap-1 rounded-sm pe-1 text-start text-2xs hover:bg-accent',
        isRoomy ? 'min-h-5.5 py-[3px]' : 'h-5.5 items-center'
      )}
    >
      <SendIcon
        className={cn(
          'size-3 shrink-0',
          isRoomy && 'mt-[3px]',
          TONE[mark.tone]
        )}
      />
      <span className={isRoomy ? 'line-clamp-2 break-words' : 'truncate'}>
        {mark.time && (
          <span className="text-muted-foreground tabular-nums">
            {mark.time}{' '}
          </span>
        )}
        {mark.text}
      </span>
    </button>
  )
}
