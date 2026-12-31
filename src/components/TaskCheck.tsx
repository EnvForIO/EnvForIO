/**
 * The circle that ticks a task, the same wherever a task is shown. (A square
 * is for a line of a note or a step, which are not tasks.)
 *
 * A native checkbox drawn with appearance: none, inside a label that gives it
 * a 28px target (modern-web-guidance `checkbox`).
 */
import { CheckIcon } from '@/components/marks'
import { cn } from '@/lib/utils'

export function TaskCheck({
  title,
  done,
  onChange,
  isLarge = false,
  isSquare = false,
  tabIndex,
}: {
  title: string
  done: boolean
  onChange: (done: boolean) => void
  isLarge?: boolean // the first level of a list
  isSquare?: boolean // a to-do of a note
  tabIndex?: number
}) {
  return (
    <label
      className="relative -m-1.5 grid size-7 shrink-0 place-items-center"
      onClick={e => e.stopPropagation()}
    >
      <input
        type="checkbox"
        tabIndex={tabIndex}
        checked={done}
        onChange={e => onChange(e.target.checked)}
        aria-label={title}
        className={cn(
          'peer appearance-none border-[1.5px] border-input transition-colors checked:border-primary checked:bg-primary hover:border-primary',
          isSquare
            ? 'size-[15px] rounded-[4px]'
            : cn('rounded-full', isLarge ? 'size-[18px]' : 'size-4')
        )}
      />
      <CheckIcon
        aria-hidden="true"
        className="pointer-events-none absolute size-3.5 text-primary-foreground opacity-0 peer-checked:opacity-100"
      />
    </label>
  )
}
