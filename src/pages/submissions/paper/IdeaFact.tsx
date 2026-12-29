/** The idea a paper is about: opens it, or picks another. */
import { useTranslation } from 'react-i18next'
import { LightbulbIcon } from 'lucide-react'
import { useJobIdeas } from '@/api/jobs'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { JobIdea } from '@/lib/tauri-bindings'
import { FACT } from '@/pages/ideas/fact'
import { useUIStore } from '@/store/ui-store'
import type { SaveFact } from '@/api/submission-edits'

export function IdeaFact({
  idea,
  isOpen,
  onOpen,
  onSave,
}: {
  idea: JobIdea | null
  isOpen: boolean
  onOpen: (open: boolean) => void
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const { data: ideas } = useJobIdeas(isOpen)
  const openIdea = useUIStore(state => state.openIdea)
  const pick = (to: number | null) => {
    void onSave({ idea: to })
    onOpen(false)
  }

  return (
    <Popover open={isOpen} onOpenChange={onOpen}>
      <PopoverTrigger className={FACT}>
        <LightbulbIcon className="size-3.5 shrink-0" />
        <span className="max-w-72 truncate">
          {idea?.title ?? t('submissions.paper.idea')}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={t('monitor.runs.findIdea')} />
          <CommandList>
            {ideas && (
              <CommandEmpty>
                {ideas.length === 0
                  ? t('monitor.runs.noIdeas')
                  : t('monitor.runs.noIdeaFound')}
              </CommandEmpty>
            )}
            {idea && (
              <>
                <CommandGroup>
                  <CommandItem onSelect={() => openIdea(idea.id)}>
                    {t('submissions.paper.openIdea')}
                  </CommandItem>
                  <CommandItem onSelect={() => pick(null)}>
                    {t('submissions.paper.removeIdea')}
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            <CommandGroup>
              {ideas
                ?.filter(i => i.id !== idea?.id)
                .map(i => (
                  <CommandItem
                    key={i.id}
                    value={`${i.title} ${i.id}`} // titles can repeat
                    onSelect={() => pick(i.id)}
                  >
                    <span className="truncate">{i.title}</span>
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
