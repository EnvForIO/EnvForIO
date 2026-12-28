/**
 * What the strip of today's hours draws: a block for each project's share of
 * the safety line and for each other task in My Day (Rust says which count,
 * `domain/today_hours.rs`), how tall each is, and where the day's time runs
 * out. Tasks too short to carry their name are one block together.
 */
import type { TodayLine } from '@/lib/tauri-bindings'

export interface Block {
  kind: 'project' | 'task'
  id: number
  label: string
  minutes: number
  color: string | null // a project's; null = a task outside projects
  done: boolean
}

/** One thing drawn: a block, or several short ones together. */
export interface Drawn {
  blocks: Block[]
  minutes: number
  height: number // px
}

/** Everything today's number counts (`hours.minutes`), as blocks. */
export function dayBlocks(
  { projects, hours }: TodayLine,
  colors: Map<number, string>
): Block[] {
  const shares: Block[] = projects.map(p => ({
    kind: 'project',
    id: p.projectId,
    label: p.name,
    minutes: p.minutes,
    color: p.color,
    done: p.doneMinutes >= p.minutes,
  }))
  const tasks: Block[] = hours.tasks.map(task => ({
    kind: 'task',
    id: task.id,
    label: task.startTime ? `${task.startTime} ${task.title}` : task.title,
    minutes: task.minutes,
    color: (task.projectId && colors.get(task.projectId)) || null,
    done: task.done,
  }))
  return [...shares, ...tasks].filter(b => b.minutes > 0)
}

/** Heights in px: true to scale, but never less than a name needs. */
export function layOut(
  blocks: Block[],
  pxPerMinute: number,
  least: number
): Drawn[] {
  const height = (minutes: number) => Math.max(least, minutes * pxPerMinute)
  const isShort = (b: Block) =>
    b.kind === 'task' && b.minutes * pxPerMinute < least
  const short = blocks.filter(isShort)
  const alone = short.length > 1 ? blocks.filter(b => !isShort(b)) : blocks
  const drawn = alone.map(b => [b])
  if (short.length > 1) drawn.push(short)
  return drawn.map(together => {
    const minutes = together.reduce((sum, b) => sum + b.minutes, 0)
    return { blocks: together, minutes, height: height(minutes) }
  })
}

/** Where the day's time runs out, and what that leaves for names. */
export interface End {
  top: number // px, from the top of the strip
  /** The block the rule is in or right under; its label stands over it. */
  at: number
  /** px from the top of that block to the rule. */
  within: number
}

/**
 * Null when the time does not run out. A rule within `edge` px of the edge of
 * a block goes on that edge, so that it cuts through no name.
 */
export function endOfDay(
  drawn: Drawn[],
  capacity: number | null,
  gap: number,
  edge: number
): End | null {
  if (capacity === null) return null
  let left = capacity
  let top = 0
  for (const [at, { minutes, height }] of drawn.entries()) {
    if (minutes > left) {
      const within = (left / minutes) * height
      const above = drawn[at - 1]
      if (within < edge && above)
        return { top: top - gap / 2, at: at - 1, within: above.height }
      const isLow = height - within < edge && within >= edge
      return isLow
        ? { top: top + height + gap / 2, at, within: height }
        : { top: top + within, at, within }
    }
    left -= minutes
    top += height + gap
  }
  return null
}

/**
 * How the text of the block with the rule stands: under the rule when it
 * would run through it (`start`, px), and how much height it has (`room`).
 * `isBeside`: the rule's label is next to the name, which leaves it space.
 */
export function textBeside(
  { within }: End,
  height: number,
  oneLine: number,
  twoLines: number
) {
  const under = height - within
  const isUnder = within < twoLines && under >= oneLine
  return isUnder
    ? { start: within, room: under, isBeside: false }
    : { start: 0, room: within, isBeside: within < oneLine * 1.6 }
}
