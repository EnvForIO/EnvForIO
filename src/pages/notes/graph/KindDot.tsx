/** A kind of thing as it looks in the graph. */
import { colourVar } from './kind-colours'
import type { Kind } from './model'

export function KindDot({ kind }: { kind: Kind }) {
  const colour = colourVar(kind)
  const isHollow = kind === 'missing'
  return (
    <span
      className="size-2.5 shrink-0 rounded-full"
      style={
        isHollow
          ? { boxShadow: `inset 0 0 0 1.75px ${colour}` }
          : { background: colour }
      }
    />
  )
}
