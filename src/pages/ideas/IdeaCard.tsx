/**
 * One idea in the list: its status as a dot, the title on up to two lines
 * with a mark if it is pinned, and one line that says what is worth
 * knowing before opening it: the deadline and the last run or the open
 * questions, else when it was touched last. All else is on its page.
 */
import { useTranslation } from 'react-i18next'
import { PinIcon } from 'lucide-react'
import type { Idea } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import type { Around } from './idea-facts'
import { IdeaLine } from './IdeaLine'
import { STATUS_COLOR } from './status'

export function IdeaCard({
  idea,
  around,
  selected,
  onSelect,
}: {
  idea: Idea
  around: Around
  selected: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected}
      className={cn(
        'list-row flex w-full items-baseline gap-2.5 py-2 text-start hover:bg-accent',
        selected && 'bg-selected hover:bg-selected'
      )}
    >
      <span
        className="size-2 shrink-0 -translate-y-px rounded-full"
        style={{ background: STATUS_COLOR[idea.status] }}
        {...tip(t(`ideas.status.${idea.status}`))}
      />
      {/* The room of the bold title, unseen: choosing moves nothing. Its last
          line is that of the news under it. */}
      <span
        data-text={idea.title}
        className={cn(
          'grid min-w-0 flex-1 text-ui *:col-start-1 *:row-start-1 before:invisible before:col-start-1 before:row-start-1 before:mb-5.5 before:line-clamp-2 before:font-medium before:content-[attr(data-text)]',
          idea.isPinned && 'before:me-5.5'
        )}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                'line-clamp-2 min-w-0 flex-1 wrap-anywhere',
                selected && 'font-medium'
              )}
            >
              {idea.title}
            </span>
            {idea.isPinned && (
              <PinIcon className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" />
            )}
          </span>
          <IdeaLine idea={idea} around={around} />
        </span>
      </span>
    </button>
  )
}
