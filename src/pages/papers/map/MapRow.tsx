/** One paper in the lists beside the map. Up and Down move between rows. */
import { useTranslation } from 'react-i18next'
import type { MapPaper } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { radiusOf } from './layout'
import { bylineOf, type Ownership } from './model'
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
  detail,
  shade,
  ownership,
  isLit,
  onSelect,
  onPoint,
}: {
  paper: MapPaper
  detail: string
  shade: string // of its year, as on the map
  ownership: Ownership
  isLit: boolean
  onSelect: (id: string) => void
  onPoint: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const dot = Math.min(13, 2 + radiusOf(paper.cited) * 0.55)
  return (
    <li>
      <button
        type="button"
        data-row={paper.workId}
        onClick={() => {
          onPoint(null)
          onSelect(paper.workId)
        }}
        onPointerEnter={() => onPoint(paper.workId)}
        onPointerLeave={() => onPoint(null)}
        onFocus={() => onPoint(paper.workId)}
        onBlur={() => onPoint(null)}
        onKeyDown={moveFocus}
        className={cn(
          'flex w-full gap-2.5 rounded-lg px-2.5 py-2 text-start transition-colors duration-150 hover:bg-foreground/[0.05] motion-reduce:transition-none',
          isLit && 'bg-foreground/[0.05]'
        )}
      >
        {/* The paper as it looks on the map. */}
        <span className="flex h-[18px] w-4 shrink-0 items-center justify-center">
          <span
            className={cn(
              'rounded-full',
              ownership !== 'none' &&
                'outline-[1.5px] outline-offset-[1.5px] outline-(--map-own)'
            )}
            style={{ background: shade, width: dot, height: dot }}
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 text-[13px]/[18px] font-medium">
            {paper.title}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {bylineOf(paper)}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {detail}
            {ownership !== 'none' && (
              <span className="ms-auto flex items-center gap-1 text-foreground">
                <OwnMark ownership={ownership} />
                {t(`paperMap.own.${ownership}`)}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}
