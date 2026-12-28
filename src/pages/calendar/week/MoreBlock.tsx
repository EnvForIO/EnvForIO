/** "+6" among the hours: what is at the same time and has no room. A click
 *  lists it, as "+3 more" does on the other views. */
import { useTranslation } from 'react-i18next'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { DayText } from '@/components/DayText'
import { EventChip } from '../EventChip'
import { TaskChip } from '../TaskChip'
import { BLOCK } from './block'
import type { Block } from './lay-out'

export function MoreBlock({
  date,
  blocks,
  colors,
  style,
}: {
  date: string
  blocks: Block[]
  colors: Map<number, string>
  style: React.CSSProperties
}) {
  const { t } = useTranslation()
  return (
    <Popover>
      <PopoverTrigger
        {...tip(t('calendar.more', { count: blocks.length }))}
        onDoubleClick={e => e.stopPropagation()}
        className={cn(
          BLOCK,
          'bg-neutral px-0 text-center font-medium text-muted-foreground'
        )}
        style={style}
      >
        +{blocks.length}
      </PopoverTrigger>
      <PopoverContent
        className="flex max-h-80 w-72 flex-col gap-1 overflow-y-auto p-3"
        onDoubleClick={e => e.stopPropagation()}
      >
        <p className="pb-1 text-ui font-semibold">
          <DayText date={date} />
        </p>
        {blocks.map(({ event, task }) =>
          event ? (
            <EventChip key={`e${event.id}`} event={event} date={date} />
          ) : (
            task && (
              <TaskChip
                key={task.id}
                task={task}
                hasEstimate
                color={
                  task.projectId === null
                    ? undefined
                    : colors.get(task.projectId)
                }
              />
            )
          )
        )}
      </PopoverContent>
    </Popover>
  )
}
