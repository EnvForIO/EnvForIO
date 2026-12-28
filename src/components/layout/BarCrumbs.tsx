/**
 * Where a page inside another one is, in the top bar beside the arrows: the
 * page above it, which a click opens, and its own name. Back is the arrow's.
 */
import { BarSlot } from './BarSlot'

export function BarCrumbs({
  above,
  here,
  onUp,
}: {
  above: string
  here: string
  onUp: () => void
}) {
  return (
    <BarSlot>
      <div
        data-tauri-drag-region
        className="flex min-w-0 items-baseline gap-2 ps-2 text-ui"
      >
        <button
          type="button"
          onClick={onUp}
          className="shrink-0 rounded-sm text-primary hover:underline"
        >
          {above}
        </button>
        <span aria-hidden="true" className="text-muted-foreground">
          /
        </span>
        <span data-tauri-drag-region className="truncate text-muted-foreground">
          {here}
        </span>
      </div>
    </BarSlot>
  )
}
