/** One paper in the lists beside the map. Up and Down move between rows. */
import { useTranslation } from 'react-i18next'
import type { MapPaper } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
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
  ownership,
  isLit,
  onSelect,
  onPoint,
}: {
  paper: MapPaper
  detail: string
  ownership: Ownership
  isLit: boolean
  onSelect: (id: string) => void
  onPoint: (id: string | null) => void
}) {
  const { t } = useTranslation()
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
          'flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-start hover:bg-foreground/[0.04]',
          isLit && 'bg-foreground/[0.04]'
        )}
      >
        <span className="line-clamp-2 text-[13px]/[18px] font-medium">
          {paper.title}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">{bylineOf(paper)}</span>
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
      </button>
    </li>
  )
}
