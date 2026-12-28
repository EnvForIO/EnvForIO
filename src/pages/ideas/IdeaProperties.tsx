/**
 * An idea's properties, one per line: status, priority, venue, deadline,
 * project and tags. The venue saves when it loses focus; choices save at
 * once.
 */
import { useTranslation } from 'react-i18next'
import { useTags } from '@/api/ideas'
import { ColorOption, PropertyRow } from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Idea, IdeaStatus, IdeaUpdate } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { formatDate, parseDate } from '@/pages/tasks/dates'
import { IdeaProject, VenueRound } from './IdeaPlan'
import { STATUS_COLOR, STATUSES } from './status'

export function IdeaProperties({
  idea,
  venue,
  onVenueChange,
  save,
}: {
  idea: Idea
  venue: string // the draft, kept by the form because every save sends it
  onVenueChange: (venue: string) => void
  save: (change: Partial<IdeaUpdate>) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col">
      <PropertyRow label={t('ideas.statusLabel')}>
        <Select
          value={idea.status}
          onValueChange={v => save({ status: v as IdeaStatus })}
        >
          <SelectTrigger
            size="sm"
            aria-label={t('ideas.statusLabel')}
            className={QUIET_CONTROL}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUSES.map(s => (
              <SelectItem key={s} value={s}>
                <ColorOption
                  color={STATUS_COLOR[s]}
                  label={t(`ideas.status.${s}`)}
                />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropertyRow>
      <PropertyRow label={t('ideas.priorityLabel')}>
        <Select
          value={String(idea.priority)}
          onValueChange={v => save({ priority: Number(v) })}
        >
          <SelectTrigger
            size="sm"
            aria-label={t('ideas.priorityLabel')}
            className={cn(
              QUIET_CONTROL,
              idea.priority === 0 && 'text-muted-foreground'
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[0, 1, 2, 3].map(p => (
              <SelectItem key={p} value={String(p)}>
                {t(`ideas.priority.${p}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropertyRow>
      <PropertyRow label={t('ideas.venue')}>
        <Input
          value={venue}
          onChange={e => onVenueChange(e.target.value)}
          onBlur={() => venue !== idea.venue && save({})}
          placeholder={t('ideas.venuePlaceholder')}
          aria-label={t('ideas.venue')}
          className={QUIET_CONTROL}
        />
        <VenueRound idea={idea} />
      </PropertyRow>
      <PropertyRow label={t('ideas.deadline')}>
        <DatePicker
          value={idea.deadline ? parseDate(idea.deadline) : undefined}
          onChange={d => save({ deadline: d ? formatDate(d) : null })}
          placeholder={t('ideas.addDeadline')}
          className={cn(
            QUIET_CONTROL,
            'w-fit',
            !idea.deadline && 'text-muted-foreground'
          )}
        />
      </PropertyRow>
      <IdeaProject idea={idea} />
      <PropertyRow label={t('ideas.tags')}>
        <TagToggles
          chosen={idea.tags.map(tag => tag.id)}
          onChange={tagIds => save({ tagIds })}
        />
      </PropertyRow>
    </div>
  )
}

/** Every tag; the idea's own are filled in. */
function TagToggles({
  chosen,
  onChange,
}: {
  chosen: number[]
  onChange: (ids: number[]) => void
}) {
  const { t } = useTranslation()
  const { data: tags = [] } = useTags()
  if (tags.length === 0)
    return (
      <span className="px-2 text-sm/8 text-muted-foreground">
        {t('ideas.noTags')}
      </span>
    )
  return (
    <div className="flex flex-wrap gap-1 py-1">
      {tags.map(tag => {
        const on = chosen.includes(tag.id)
        return (
          <button
            key={tag.id}
            type="button"
            aria-pressed={on}
            onClick={() =>
              onChange(
                on ? chosen.filter(id => id !== tag.id) : [...chosen, tag.id]
              )
            }
            className={cn(
              'h-6 rounded-md px-2 text-xs',
              on
                ? 'bg-selected text-selected-text'
                : 'text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground'
            )}
          >
            #{tag.name}
          </button>
        )
      })}
    </div>
  )
}
