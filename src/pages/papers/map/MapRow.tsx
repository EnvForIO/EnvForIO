/** One paper in the lists beside the map. Up and Down move between rows. */
import { useTranslation } from 'react-i18next'
import type { MapPaper } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { radiusOf } from './layout'
import { bylineOf } from './model'
import { OwnMark } from './OwnMark'

function moveFocus(e: React.KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (!step) return
  e.preventDefault()
  const item = e.currentTarget.closest('li')
  const next =
    step > 0 ? item?.nextElementSibling : item?.previousElementSibling
  next?.querySelector('button')?.focus()
}

export function MapRow({
  paper,
  shade,
  isLit,
  onSelect,
  onPoint,
}: {
  paper: MapPaper
  shade: string // of its year, as on the map
  isLit: boolean
  onSelect: (id: string) => void
  onPoint: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const dot = Math.min(13, 2 + radiusOf(paper.citedHere) * 0.55)
  return (
    <li>
      <button
        type="button"
        data-row={paper.id}
        onClick={() => {
          onPoint(null)
          onSelect(paper.id)
        }}
        onPointerEnter={() => onPoint(paper.id)}
        onPointerLeave={() => onPoint(null)}
        onFocus={() => onPoint(paper.id)}
        onBlur={() => onPoint(null)}
        onKeyDown={moveFocus}
        className={cn(
          'flex w-full gap-2.5 rounded-lg px-2.5 py-2 text-start hover:bg-accent motion-reduce:transition-none',
          isLit && 'bg-accent'
        )}
      >
        {/* The paper as it looks on the map. */}
        <span className="flex h-[18px] w-4 shrink-0 items-center justify-center">
          <span
            className={cn(
              'rounded-full',
              paper.hasNotes &&
                'outline-[1.5px] outline-offset-[1.5px] outline-foreground'
            )}
            style={{ background: shade, width: dot, height: dot }}
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 text-ui/[1.35] font-medium">
            {paper.title}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {bylineOf(paper)}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground empty:hidden">
            {paper.citedHere > 0 &&
              t('paperMap.citedHere', { count: paper.citedHere })}
            {paper.hasNotes && (
              <span className="flex items-center gap-1 text-foreground not-first:ms-auto">
                <OwnMark />
                {t('paperMap.withNotes')}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}
