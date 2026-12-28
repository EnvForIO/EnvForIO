/**
 * One paper in the Library's list: the title on up to two lines and the
 * byline (`row-tops.ts` counts on these sizes and insets), its reading status, how many ideas
 * use it, whether it has your notes or a PDF, and a mark if it is only in
 * EnvForIO.
 */
import { useTranslation } from 'react-i18next'
import { FileTextIcon, LightbulbIcon, SquarePenIcon } from 'lucide-react'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { paperByline, READING_COLOR } from './format'
import type { LibraryRow } from './library'

export function LibraryListRow({
  row,
  selected,
  isCursor,
  onClick,
  onOpen,
  position,
  count,
  style,
}: {
  row: LibraryRow
  selected: boolean
  isCursor: boolean // where the keyboard is
  onClick: (e: React.MouseEvent) => void
  onOpen: () => void
  position: number
  count: number
  style: React.CSSProperties
}) {
  const { t } = useTranslation()
  const reading = row.paper?.status
  const status = reading ? t(`papers.status.${reading}`) : undefined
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
        'absolute inset-x-0 flex flex-col justify-center gap-0.5 list-row select-none hover:bg-accent',
        selected && 'bg-selected hover:bg-selected',
        isCursor &&
          'outline-ring group-focus-visible/papers:outline-2 group-focus-visible/papers:-outline-offset-2'
      )}
    >
      <div className="flex items-start gap-2">
        <span
          className={cn(
            'line-clamp-2 min-w-0 flex-1 text-sm wrap-anywhere',
            selected && 'font-medium'
          )}
        >
          {row.title || t('library.untitled')}
        </span>
        {reading && (
          <span
            role="img"
            aria-label={status}
            {...tip(status)}
            className="mt-1.5 size-2 shrink-0 rounded-full"
            style={{ background: READING_COLOR[reading] }}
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
        {row.paper?.notes && (
          <SquarePenIcon
            aria-label={t('library.hasNotes')}
            className="size-3 shrink-0"
          />
        )}
        {row.hasPdf && (
          <FileTextIcon
            aria-label={t('library.hasPdf')}
            className="size-3 shrink-0"
          />
        )}
      </div>
    </div>
  )
}
