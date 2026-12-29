/**
 * The ring before what the user has to do: a click says that it is done, one
 * on the tick takes that back. The venue's own days have a dot instead.
 */
import { CheckIcon } from '@/components/marks'
import { IconButton } from '@/components/IconButton'
import { cn } from '@/lib/utils'
import { isMissed } from './use-steady'

const SHAPE =
  'z-1 -ms-1 mt-2 -me-1 grid size-4 shrink-0 place-items-center rounded-full'
const DONE = 'bg-primary text-primary-foreground'

export function Ring({
  of,
  label,
  isDone = false,
  isPending,
  onClick,
}: {
  of: string // the thing: the same before and after it is done
  label: string // what a click does
  isDone?: boolean
  isPending: boolean
  onClick: () => void
}) {
  return (
    <IconButton
      label={label}
      disabled={isPending}
      onClick={e => {
        if (!isMissed(of, e.detail > 0)) onClick()
      }}
      className={cn(
        SHAPE,
        isDone
          ? DONE
          : 'border-[1.5px] border-muted-foreground bg-background text-transparent hover:border-primary hover:text-primary focus-visible:text-primary'
      )}
    >
      <CheckIcon className="size-3" />
    </IconButton>
  )
}

/** Done, with other steps after it: only History takes it back. */
export const DoneMark = () => (
  <span aria-hidden="true" className={cn(SHAPE, DONE)}>
    <CheckIcon className="size-3" />
  </span>
)
