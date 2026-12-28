/**
 * One paper in the Library's list: title and byline on one line each (the
 * list counts on the height), then its reading status, how many ideas use
 * it, whether it has a PDF, and a mark if it is only in EnvForIO.
 */
import { useTranslation } from 'react-i18next'
import { FileTextIcon, LightbulbIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { paperByline, READING_COLOR } from './format'
import type { LibraryRow } from './library'

export function LibraryListRow({
  row,
  selected,
  onClick,
  onOpen,
  position,
  count,
  style,
}: {
  row: LibraryRow
  selected: boolean
  onClick: (e: React.MouseEvent) => void
  onOpen: () => void
  position: number
  count: number
  style: React.CSSProperties
}) {
  const { t } = useTranslation()
  const status = row.paper && t(`papers.status.${row.paper.status}`)
  const ideas = row.paper?.ideaCount ?? 0
  return (
    // The keyboard is handled by the list, which keeps the focus.
    <div
      id={`row-${row.id}`}
      role="option"
      aria-selected={selected}
      aria-posinset={position + 1}
      aria-setsize={count}
      onClick={onClick}
      onDoubleClick={onOpen}
      style={style}
      className={cn(
        'absolute inset-x-0 flex flex-col justify-center gap-0.5 rounded-md px-2 select-none hover:bg-foreground/[0.04]',
        selected && 'bg-selected hover:bg-selected'
      )}
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {row.title || t('library.untitled')}
        </span>
        {row.paper && status && (
          <span
            role="img"
            aria-label={status}
            title={status}
            className="size-2 shrink-0 rounded-full"
            style={{ background: READING_COLOR[row.paper.status] }}
          />
        )}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {row.fileType ? t('library.noDetails') : paperByline(row)}
        </span>
        {ideas > 0 && (
          <span className="flex shrink-0 items-center gap-0.5">
            <LightbulbIcon className="size-3" />
            {ideas}
          </span>
        )}
        {row.zoteroKey === null && (
          <span className="shrink-0">{t('library.own')}</span>
        )}
        {row.hasPdf && (
          <FileTextIcon
            aria-label={t('library.hasPdf')}
            className="size-3 shrink-0 opacity-60"
          />
        )}
      </div>
    </div>
  )
}
