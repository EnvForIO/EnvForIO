/**
 * Today's hours as a strip beside My Day ("Planner"): the day's available
 * time from top to bottom, a block for each project's share of today's
 * safety line and for each other task of the list with an estimate or a time
 * slot, the free time left, and a rule with the available time ("6h") on it where
 * the day runs out when it is over (what is too much is said in red above the
 * list, once). Whether today fits is a picture, not a sum to work out; the sum
 * is above the list (`TodayHours`). What is in it is worked out in
 * `day-blocks.ts`.
 */
import { useTranslation } from 'react-i18next'
import { useTodayLine } from '@/api/plans'
import { useProjects } from '@/api/projects'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useScaled } from '@/hooks/use-scaled'
import { formatMinutes } from '@/lib/duration'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import {
  dayBlocks,
  endOfDay,
  layOut,
  textBeside,
  type Block,
  type Drawn,
} from './day-blocks'
import { tip } from '@/lib/tip'
import { named } from '@/i18n/words'

const HEIGHT = 440 // px at most for the whole day's scale
const HOUR = 32 // px at most for an hour, so a short day stays small
const LABELLED = 24 // px a block needs to carry its label inside
const TWO_LINES = 40 // px, and its time under that
const GAP = 2 // px between two blocks

const BLOCK =
  'flex shrink-0 flex-col items-stretch justify-start overflow-hidden rounded-sm bg-neutral text-foreground px-2 py-1 text-start text-2xs leading-tight hover:brightness-95 dark:hover:brightness-110'

export function DayStrip() {
  const { t } = useTranslation()
  const { data: line } = useTodayLine()
  const { data: projects = [] } = useProjects()
  const selectTask = useUIStore(state => state.selectTask)
  const openPreferencesAt = useUIStore(state => state.openPreferencesAt)
  const least = useScaled(LABELLED)
  const twoLines = useScaled(TWO_LINES)
  const hour = useScaled(HOUR)
  if (!line) return null

  const { capacity, hours } = line
  const { unestimated } = hours
  const blocks = dayBlocks(line, new Map(projects.map(p => [p.id, p.color])))
  const pxPerMinute = Math.min(
    hour / 60,
    HEIGHT / Math.max(capacity ?? 0, hours.minutes, 60)
  )
  const drawn = layOut(blocks, pxPerMinute, least)
  const end = endOfDay(drawn, capacity, GAP, least * 0.7)
  const free = capacity === null ? 0 : capacity - hours.minutes
  const first = unestimated[0]

  return (
    <aside className="flex w-full flex-col gap-3 overflow-y-auto px-5 pt-(--page-top) pb-4">
      <div className="page-head mb-0">
        <h2 className="text-ui font-semibold">{t('plans.strip.title')}</h2>
      </div>

      <div className="relative flex shrink-0 flex-col" style={{ gap: GAP }}>
        {drawn.map((d, i) => {
          const [only] = d.blocks
          const text =
            end?.at === i ? textBeside(end, d.height, least, twoLines) : WHOLE
          return d.blocks.length === 1 && only ? (
            <BlockButton
              key={only.kind + only.id}
              block={only}
              height={d.height}
              text={text}
            />
          ) : (
            <ShortTasks key="short" drawn={d} text={text} />
          )
        })}
        {free > 0 && drawn.length > 0 && (
          <div
            className="flex shrink-0 items-start px-2 py-1 text-2xs text-muted-foreground"
            style={{ height: Math.max(least, free * pxPerMinute) }}
          >
            {t('plans.strip.free', { minutes: formatMinutes(free) })}
          </div>
        )}
        {end !== null && capacity !== null && (
          <div
            className="pointer-events-none absolute inset-x-0 border-t-2 border-foreground/70"
            style={{ top: end.top - 1 }}
          >
            <span
              {...tip(
                t('plans.strip.limit', { minutes: formatMinutes(capacity) })
              )}
              className="pointer-events-auto absolute end-2 bottom-px text-2xs font-medium whitespace-nowrap tabular-nums"
            >
              {formatMinutes(capacity)}
            </span>
          </div>
        )}
        {drawn.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {t('plans.strip.empty')}
          </p>
        )}
      </div>

      {first && (
        <button
          type="button"
          {...tip(first.title)}
          onClick={() => selectTask(first.id)}
          className="text-start text-xs text-primary hover:underline"
        >
          {t('plans.strip.unestimated', { count: unestimated.length })}
        </button>
      )}
      {capacity === null && (
        <button
          type="button"
          onClick={() => openPreferencesAt('planning')}
          className="text-start text-xs text-primary hover:underline"
        >
          {t('plans.strip.noTime')}
        </button>
      )}
    </aside>
  )
}

/** Opens what a block stands for. */
function useOpen() {
  const selectTask = useUIStore(state => state.selectTask)
  const selectProject = useUIStore(state => state.selectProject)
  return ({ kind, id }: Block) =>
    kind === 'project' ? selectProject(id) : selectTask(id)
}

type Text = Omit<ReturnType<typeof textBeside>, 'room'> & { room?: number }

const WHOLE: Text = { start: 0, isBeside: false } // the block has its text alone

function BlockButton({
  block,
  height,
  text: { start, room = height, isBeside },
}: {
  block: Block
  height: number
  text: Text
}) {
  const open = useOpen()
  const twoLines = useScaled(TWO_LINES)
  const threeLines = useScaled(TWO_LINES + 16)
  const { label, minutes, color, done } = block
  return (
    <button
      type="button"
      {...tip(named(label, formatMinutes(minutes)))}
      onClick={() => open(block)}
      className={cn(BLOCK, done && 'text-muted-foreground line-through')}
      style={{
        height,
        paddingBlockStart: start > 0 ? start + 4 : undefined,
      }}
    >
      <span
        className={cn(
          'relative shrink-0 ps-3.5 font-medium',
          isBeside && 'pe-12',
          room >= threeLines ? 'line-clamp-2 break-words' : 'truncate'
        )}
      >
        <span
          className="absolute start-0 top-[0.2lh] size-2 rounded-full"
          style={{ background: color ?? 'var(--muted-foreground)' }}
        />
        {label}
      </span>
      {room >= twoLines && (
        <span className="ps-3.5 text-muted-foreground tabular-nums">
          {formatMinutes(minutes)}
        </span>
      )}
    </button>
  )
}

/** "3 short tasks, 1h 40m"; a click lists them. */
function ShortTasks({ drawn, text }: { drawn: Drawn; text: Text }) {
  const { t } = useTranslation()
  const open = useOpen()
  return (
    <Popover>
      <PopoverTrigger
        className={BLOCK}
        style={{
          height: drawn.height,
          paddingBlockStart: text.start > 0 ? text.start + 4 : undefined,
        }}
      >
        <span
          className={cn(
            'shrink-0 truncate font-medium',
            text.isBeside && 'pe-12'
          )}
        >
          {t('plans.strip.short', {
            count: drawn.blocks.length,
            minutes: formatMinutes(drawn.minutes),
          })}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex max-h-80 w-64 flex-col overflow-y-auto p-1"
      >
        {drawn.blocks.map(block => (
          <button
            key={block.id}
            type="button"
            onClick={() => open(block)}
            className="flex gap-3 rounded-md px-2 py-1.5 text-start text-ui hover:bg-accent"
          >
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                block.done && 'text-muted-foreground line-through'
              )}
            >
              {block.label}
            </span>
            <span className="text-xs/5 text-muted-foreground tabular-nums">
              {formatMinutes(block.minutes)}
            </span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
