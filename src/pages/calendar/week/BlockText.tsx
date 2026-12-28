/**
 * The title of a block and under it its time and place, in whole lines. A
 * long title may take all of them: where the block stands says when it is.
 */
import { useScaled } from '@/hooks/use-scaled'

const LINE = 17.6 // px, at the default text size

export function BlockText({
  title,
  more,
  height,
}: {
  title: string
  more: string
  height: number // px of the block
}) {
  const line = useScaled(LINE)
  const lines = Math.max(1, Math.floor((height - 3) / line))
  return (
    <span
      className="overflow-hidden"
      style={{
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: lines,
      }}
    >
      <span className="font-medium">{title}</span>
      {lines > 1 && (
        <span className="text-muted-foreground tabular-nums">
          <br />
          {more}
        </span>
      )}
    </span>
  )
}
