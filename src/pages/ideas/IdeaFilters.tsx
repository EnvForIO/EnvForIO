/**
 * What is in the two menus above the idea list: which ideas (all, pinned,
 * unfinished or one status), and which tag, each with its count. The two
 * work together. A new tag can be typed after the others.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useCreateTag, useIdeaCounts, useTags } from '@/api/ideas'
import { FilterChip } from '@/components/FilterChip'
import { isEnter } from '@/lib/keys'
import type { IdeaFilter } from '@/lib/tauri-bindings'
import { PLAIN_COLOR, stored } from '@/lib/user-colors'
import { NO_FILTER, STATUS_COLOR, STATUSES } from './status'

interface Props {
  filter: IdeaFilter
  onChange: (filter: IdeaFilter) => void
}

export function StatusFilters({ filter, onChange }: Props) {
  const { t } = useTranslation()
  const { data: counts } = useIdeaCounts()
  if (!counts) return null
  // The tag stays as it is.
  const kind = { ...NO_FILTER, tagId: filter.tagId }
  const isAll = !filter.pinned && !filter.unfinished && filter.status === null
  return (
    <div className="flex flex-wrap gap-1.5">
      <FilterChip
        active={isAll}
        onClick={() => onChange(kind)}
        label={t('ideas.all')}
        count={counts.all}
      />
      <FilterChip
        active={filter.pinned}
        onClick={() => onChange({ ...kind, pinned: true })}
        label={t('ideas.pinned')}
        count={counts.pinned}
      />
      <FilterChip
        active={filter.unfinished}
        onClick={() => onChange({ ...kind, unfinished: true })}
        label={t('ideas.unfinished')}
        count={counts.unfinished}
      />
      {STATUSES.map(status => (
        <FilterChip
          key={status}
          active={filter.status === status}
          onClick={() => onChange({ ...kind, status })}
          color={STATUS_COLOR[status]}
          label={t(`ideas.status.${status}`)}
          count={counts.byStatus.find(([s]) => s === status)?.[1] ?? 0}
        />
      ))}
    </div>
  )
}

export function TagFilters({ filter, onChange }: Props) {
  const { t } = useTranslation()
  const { data: counts } = useIdeaCounts()
  const { data: tags = [] } = useTags()
  const createTag = useCreateTag()
  const [newTag, setNewTag] = useState('')
  const tagCount = new Map(counts?.byTag)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map(tag => (
        <FilterChip
          key={tag.id}
          active={filter.tagId === tag.id}
          onClick={() =>
            onChange({
              ...filter,
              tagId: filter.tagId === tag.id ? null : tag.id,
            })
          }
          label={`#${tag.name}`}
          count={tagCount.get(tag.id) ?? 0}
        />
      ))}
      <input
        value={newTag}
        onChange={e => setNewTag(e.target.value)}
        onKeyDown={e => {
          if (!isEnter(e) || newTag.trim() === '') return
          const name = newTag
          setNewTag('')
          createTag.mutate(
            { name, color: stored(PLAIN_COLOR) },
            {
              onError: error => {
                setNewTag(now => now || name)
                toast.error(errorText(error))
              },
            }
          )
        }}
        placeholder={t('ideas.newTag')}
        aria-label={t('ideas.newTag')}
        className="h-8 w-28 rounded-full bg-muted px-3 text-xs outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
      />
    </div>
  )
}
