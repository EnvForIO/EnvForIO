/**
 * A list beside the selected item, each scrolling on its own: the body of
 * Ideas and Library.
 */
import { FitScrollArea } from './FitScrollArea'

export function ListDetail({
  list,
  detail,
}: {
  list: React.ReactNode
  detail: React.ReactNode
}) {
  return (
    <div className="flex min-h-0 flex-1 gap-2">
      {/* A share of the width, so the detail keeps room in a small window. */}
      <FitScrollArea className="w-2/5 max-w-80 shrink-0">
        <div className="flex flex-col pe-3 pb-6">{list}</div>
      </FitScrollArea>
      <FitScrollArea className="min-w-0 flex-1">
        {/* Room at the left for focus rings and for boxes that hang there. */}
        <div className="ps-2 pe-3 pb-6">{detail}</div>
      </FitScrollArea>
    </div>
  )
}
