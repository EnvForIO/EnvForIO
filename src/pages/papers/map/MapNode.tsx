/**
 * One paper of the picture. The user's own papers have a ring around them,
 * those with notes a dot on it as well; the centre stands in a pale disc.
 */
import type { Circle } from './labels'
import type { Ownership } from './model'

export function MapNode({
  circle: { id, x, y, r },
  color,
  ownership,
  isCentre,
  isSelected,
  isDim,
  onPoint,
}: {
  circle: Circle
  color: string
  ownership: Ownership
  isCentre: boolean
  isSelected: boolean
  isDim: boolean
  onPoint: (id: string | null) => void
}) {
  const ring = r + 3.5
  const corner = ring * Math.SQRT1_2
  return (
    <g
      data-paper={id}
      transform={`translate(${x} ${y})`}
      opacity={isDim ? 0.15 : 1}
      className="cursor-pointer transition-opacity duration-150 motion-reduce:transition-none"
      onPointerEnter={() => onPoint(id)}
      onPointerLeave={() => onPoint(null)}
    >
      {/* Small circles are still easy to hit. */}
      <circle r={Math.max(r + 5, 14)} fill="transparent" />
      {isCentre && <circle r={r + 11} fill="var(--primary)" opacity={0.16} />}
      {isSelected && (
        <circle
          r={ring + 4}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={2}
        />
      )}
      <circle r={r} fill={color} stroke="var(--background)" strokeWidth={1.5} />
      {ownership !== 'none' && (
        <circle
          r={ring}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth={2}
        />
      )}
      {ownership === 'notes' && (
        <circle
          cx={corner}
          cy={-corner}
          r={4.5}
          fill="var(--foreground)"
          stroke="var(--background)"
          strokeWidth={1.5}
        />
      )}
    </g>
  )
}
