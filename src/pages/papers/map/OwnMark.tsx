/** The ring of the user's own papers, as on the map, for lists and text. */
import type { Ownership } from './model'

export function OwnMark({ ownership }: { ownership: Ownership }) {
  if (ownership === 'none') return null
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 14 14"
      className="size-3.5 shrink-0 text-(--map-own)"
    >
      <circle
        cx={6.5}
        cy={7.5}
        r={5}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
      />
      {ownership === 'notes' && (
        <circle cx={10.5} cy={3.5} r={3} fill="currentColor" />
      )}
    </svg>
  )
}
