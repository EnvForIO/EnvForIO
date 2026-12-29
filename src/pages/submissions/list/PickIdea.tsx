/** Which idea the paper is about: a word beside the title that opens a list
 *  to search, and then the idea with a way to take it off. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LightbulbIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useIdeas } from '@/api/ideas'
import { IconButton } from '@/components/IconButton'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { Idea } from '@/lib/tauri-bindings'
import { NO_FILTER } from '@/pages/ideas/status'
import { ideaNamed } from './draft'

export function PickIdea({
  ideaId,
  title,
  onPick,
}: {
  ideaId: number | null
  title: string // of the paper: an idea of this name is offered at once
  onPick: (idea: Idea | null) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { data: ideas = [] } = useIdeas(NO_FILTER)
  const chosen = ideas.find(idea => idea.id === ideaId)
  const same = chosen ? undefined : ideaNamed(ideas, title)
  if (ideas.length === 0) return null

  return (
    <div className="flex min-w-0 items-center gap-x-3 text-xs">
      {same && (
        <button
          type="button"
          onClick={() => onPick(same)}
          className="flex h-6 min-w-0 items-center gap-1.5 rounded-sm text-primary hover:underline"
        >
          <LightbulbIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{t('submissions.add.sameIdea')}</span>
        </button>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="flex h-6 min-w-0 items-center gap-1.5 rounded-sm text-primary hover:underline">
          {chosen && (
            <LightbulbIcon className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">
            {chosen
              ? t('submissions.add.ofIdea', { title: chosen.title })
              : t(
                  same
                    ? 'submissions.add.otherIdea'
                    : 'submissions.add.pickIdea'
                )}
          </span>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-88 p-0">
          <Command>
            <CommandInput placeholder={t('submissions.add.findIdea')} />
            <CommandList>
              <CommandEmpty>{t('submissions.add.noIdea')}</CommandEmpty>
              <CommandGroup>
                {ideas.map(idea => (
                  <CommandItem
                    key={idea.id}
                    value={`${idea.title} ${idea.id}`} // titles can repeat
                    onSelect={() => {
                      onPick(idea)
                      setOpen(false)
                    }}
                  >
                    <span className="truncate">{idea.title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {chosen && (
        <IconButton
          label={t('submissions.add.noIdeaOf')}
          onClick={() => onPick(null)}
          className="text-muted-foreground hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </IconButton>
      )}
    </div>
  )
}
