/** "Fill it from": the run, paper or idea a new note is about, found by typing
 *  a word of it. None is fine too. */
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import { useTemplateChoices } from '@/api/note-templates'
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
import type { TemplateChoice, TemplateKind } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'

export function FillFrom({
  kind,
  chosen,
  onPick,
}: {
  kind: TemplateKind
  chosen: TemplateChoice | null
  onPick: (choice: TemplateChoice | null) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { data: choices } = useTemplateChoices(
    kind,
    useDeferredValue(search),
    open
  )
  const pick = (choice: TemplateChoice | null) => {
    onPick(choice)
    setOpen(false)
    setSearch('')
  }
  return (
    // Modal: else the dialog around it keeps the wheel from the list.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id="template-from"
        className="field h-9 w-full justify-between gap-2 text-start text-sm"
      >
        <span className={cn('truncate', !chosen && 'text-muted-foreground')}>
          {chosen?.title ?? t('templates.fromNothing')}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={t(`templates.find.${kind}`)}
          />
          <CommandList>
            {choices && (
              <CommandEmpty>{t('templates.nothingFound')}</CommandEmpty>
            )}
            <CommandGroup>
              {chosen && search === '' && (
                <CommandItem value="nothing" onSelect={() => pick(null)}>
                  {t('templates.fromNothing')}
                </CommandItem>
              )}
              {choices?.map(choice => (
                <CommandItem
                  key={JSON.stringify(choice.target)}
                  value={JSON.stringify(choice.target)}
                  onSelect={() => pick(choice)}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {choice.title}
                  </span>
                  <span className="max-w-32 shrink-0 truncate text-xs text-muted-foreground">
                    {choice.about}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
