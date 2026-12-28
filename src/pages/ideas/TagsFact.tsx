/** An idea's tags in its line of facts; a click opens the list to pick from. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCreateTag, useIdeaCounts, useSaveIdea, useTags } from '@/api/ideas'
import { TagPicker } from '@/components/TagField'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { FACT, type FactProps } from './fact'

const TAG_COLOR = '#64748b' // not shown anywhere yet

export function TagsFact({ idea, isAsked, onLeave }: FactProps) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  const createTag = useCreateTag()
  const { data: tags = [] } = useTags()
  const used = new Map(useIdeaCounts().data?.byTag)
  const [open, setOpen] = useState(isAsked)
  if (idea.tags.length === 0 && !open) return null
  const close = () => {
    setOpen(false)
    onLeave()
  }
  const options = [...tags].sort(
    (a, b) =>
      (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) ||
      a.name.localeCompare(b.name)
  )
  return (
    <Popover open={open} onOpenChange={to => (to ? setOpen(true) : close())}>
      <PopoverTrigger className={FACT} aria-label={t('ideas.tags')}>
        <span className="truncate">
          {idea.tags.map(tag => `#${tag.name}`).join(' ') || t('ideas.tags')}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-64 p-0"
        onEscapeKeyDown={e => e.preventDefault()} // the list's own
      >
        <TagPicker
          value={idea.tags}
          options={options}
          onChange={change =>
            void save(now => ({ tagIds: change(now.tags.map(tag => tag.id)) }))
          }
          onCreate={async name =>
            (await createTag.mutateAsync({ name, color: TAG_COLOR })).id
          }
          onClose={close}
        />
      </PopoverContent>
    </Popover>
  )
}
