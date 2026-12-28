/**
 * One idea's row in the list: its status as a dot, the title on up to two
 * lines, the start of its description, and one quiet line with venue, days
 * left, progress, open problems and tags.
 */
import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon, FlagIcon, PinIcon } from 'lucide-react'
import { useToday } from '@/api/tasks'
import type { Idea } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { parseDate } from '@/pages/tasks/dates'
import { PRIORITY_COLOR, STATUS_COLOR } from './status'

const daysBetween = (from: string, to: string) =>
  Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000)

export function IdeaCard({
  idea,
  selected,
  onSelect,
}: {
  idea: Idea
  selected: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const today = useToday()
  const daysLeft =
    idea.deadline && today ? daysBetween(today, idea.deadline) : null

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected}
      className={cn(
        'list-row flex w-full items-baseline gap-2.5 py-2.5 text-start hover:bg-foreground/[0.04]',
        selected && 'bg-selected hover:bg-selected'
      )}
    >
      <span
        className="size-2 shrink-0 -translate-y-px rounded-full"
        style={{ background: STATUS_COLOR[idea.status] }}
        title={t(`ideas.status.${idea.status}`)}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline gap-2">
          <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium">
            {idea.title}
          </span>
          {idea.priority > 1 && (
            <FlagIcon
              className="size-3.5 shrink-0 translate-y-0.5"
              style={{
                color: PRIORITY_COLOR[idea.priority],
                fill: PRIORITY_COLOR[idea.priority],
              }}
            />
          )}
          {idea.isPinned && (
            <PinIcon className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" />
          )}
        </span>
        {idea.description && (
          <span className="truncate text-xs text-muted-foreground">
            {idea.description}
          </span>
        )}
        <span className="flex h-[1lh] flex-wrap items-center gap-x-2.5 overflow-hidden text-xs whitespace-nowrap text-muted-foreground tabular-nums empty:hidden">
          {idea.venue && <span>{idea.venue}</span>}
          {daysLeft !== null && (
            <span className={cn(daysLeft < 0 && 'text-destructive')}>
              {daysLeft >= 0
                ? t('ideas.daysLeft', { count: daysLeft })
                : t('ideas.daysOver', { count: -daysLeft })}
            </span>
          )}
          {idea.stepsDone > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="h-[3px] w-8 overflow-hidden rounded-full bg-foreground/15">
                <span
                  className="block h-full bg-primary"
                  style={{
                    width: `${(idea.stepsDone / idea.stepCount) * 100}%`,
                  }}
                />
              </span>
              {idea.stepsDone}/{idea.stepCount}
            </span>
          )}
          {idea.openProblems > 0 && (
            <span className="flex items-center gap-0.5 text-soon">
              <AlertTriangleIcon className="size-3" />
              {idea.openProblems}
            </span>
          )}
          {/* As many as fit; what does not wraps out of sight. They are all
              on the idea's page. */}
          {idea.tags.map(tag => (
            <span key={tag.id} className="h-[1lh]">
              #{tag.name}
            </span>
          ))}
        </span>
      </span>
    </button>
  )
}
