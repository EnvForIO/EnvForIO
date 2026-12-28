/**
 * The title of the paper the pointer is on. Labels only have a name and a
 * year, and a group can write twenty papers in one year.
 */
import type { Circle } from './labels'
import { LINE } from './labels'
import type { Size } from './viewport'

const WIDTH = 256
const EDGE = 8
const TALLEST = 72 // three lines
const LABEL = LINE + 8 // the label may be on this side of the circle

export function MapTip({
  title,
  at: { x, y, r },
  size,
}: {
  title: string
  at: Circle
  size: Size
}) {
  const left = Math.max(
    EDGE,
    Math.min(x - WIDTH / 2, size.width - WIDTH - EDGE)
  )
  const isLow = y + r + LABEL + TALLEST > size.height
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute flex justify-center"
      style={{
        left,
        width: WIDTH,
        ...(isLow
          ? { bottom: size.height - y + r + LABEL }
          : { top: y + r + LABEL }),
      }}
    >
      <p className="line-clamp-3 rounded-md border bg-popover px-2.5 py-1.5 text-xs text-balance text-popover-foreground shadow-md">
        {title}
      </p>
    </div>
  )
}
