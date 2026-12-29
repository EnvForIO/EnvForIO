/**
 * What the idea list shows, in one line above it: "All 7", words to look for,
 * and "Tag". The two menus open their choices with counts, so these do not
 * stand between the user and the ideas all day. A chosen tag shows, and one click removes it.
 */
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useIdeas, useTags } from '@/api/ideas'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { IdeaFilter } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { StatusFilters, TagFilters } from './IdeaFilters'
import { tip } from '@/lib/tip'

const BUTTON =
  'flex h-7 min-w-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors duration-100 hover:bg-accent hover:text-foreground data-[state=open]:bg-accent'

export function IdeaFilterBar({
  words,
  onWords,
  ...props
}: {
  filter: IdeaFilter
  onChange: (filter: IdeaFilter) => void
  words: string
  onWords: (words: string) => void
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
      <input
        type="search"
        value={words}
        onChange={e => onWords(e.target.value)}
        onKeyDown={e => e.key === 'Escape' && onWords('')}
        placeholder={t('ideas.search')}
        aria-label={t('ideas.search')}
        className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground hover:bg-accent focus:bg-foreground/[0.05]"
      />
      <Popover>
        <PopoverTrigger className={cn(BUTTON, 'max-w-28')}>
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
          {...tip(t('ideas.clearTag'))}
          onClick={() => onChange({ ...filter, tagId: null })}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </button>
      )}
    </div>
  )
}
