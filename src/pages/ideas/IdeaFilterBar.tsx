/**
 * What the idea list shows, in one line above it: "All 7" and "Tag". Each
 * opens its choices with their counts, so they do not stand between the
 * user and the ideas all day. A chosen tag shows, and one click removes it.
 */
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, XIcon } from 'lucide-react'
import { useIdeas, useTags } from '@/api/ideas'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { IdeaFilter } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { StatusFilters, TagFilters } from './IdeaFilters'

const BUTTON =
  'flex h-7 min-w-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors duration-100 hover:bg-foreground/[0.05] hover:text-foreground data-[state=open]:bg-foreground/[0.05]'

export function IdeaFilterBar(props: {
  filter: IdeaFilter
  onChange: (filter: IdeaFilter) => void
}) {
  const { t } = useTranslation()
  const { filter, onChange } = props
  const { data: tags = [] } = useTags()
  const { data: shown = [] } = useIdeas(filter)
  const tag = tags.find(one => one.id === filter.tagId)
  const kind = filter.pinned
    ? 'pinned'
    : filter.unfinished
      ? 'unfinished'
      : 'all'
  return (
    <div className="flex items-center gap-1 py-1">
      <Popover>
        <PopoverTrigger className={cn(BUTTON, 'shrink-0')}>
          <span className="font-medium text-foreground">
            {t(
              filter.status ? `ideas.status.${filter.status}` : `ideas.${kind}`
            )}
          </span>
          <span className="tabular-nums">{shown.length}</span>
          <ChevronDownIcon className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-88 p-3">
          <StatusFilters {...props} />
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger className={cn(BUTTON, 'ms-auto')}>
          <span
            className={cn('truncate', tag && 'font-medium text-foreground')}
          >
            {tag ? `#${tag.name}` : t('ideas.tagFilter')}
          </span>
          <ChevronDownIcon className="size-3.5 shrink-0" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-3">
          <TagFilters {...props} />
        </PopoverContent>
      </Popover>
      {tag && (
        <button
          type="button"
          aria-label={t('ideas.clearTag')}
          title={t('ideas.clearTag')}
          onClick={() => onChange({ ...filter, tagId: null })}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </button>
      )}
    </div>
  )
}
