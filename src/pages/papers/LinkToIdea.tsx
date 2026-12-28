/**
 * Links papers to an idea, or to a new one: typed text names it, else the
 * (first) paper does. The key I in the Library's list opens it too, which is
 * why whether it is open is in the store.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useCreateIdea, useIdeas } from '@/api/ideas'
import { errorText } from '@/api/papers'
import { useLinkToIdea, type LibraryRef } from '@/api/zotero'
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { ReturnFocus } from '@/components/ui/return-focus'
import { notice } from '@/lib/notice'
import type { Idea } from '@/lib/tauri-bindings'
import { searchIdeas } from '@/pages/ideas/search'
import { NO_FILTER } from '@/pages/ideas/status'
import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'

const NEW = 'new' // an idea's value ends in its id

export function LinkToIdea({
  refs,
  title,
  children,
}: {
  refs: LibraryRef[]
  title: string // of the (first) paper
  children: React.ReactNode // the choice opens under this
}) {
  const { t } = useTranslation()
  const open = useLibraryStore(state => state.linking)
  const setOpen = useLibraryStore(state => state.setLinking)
  const [typed, setTyped] = useState('')
  const { data: ideas = [] } = useIdeas(NO_FILTER)
  const createIdea = useCreateIdea()
  const link = useLinkToIdea()

  const linkTo = async (idea: Pick<Idea, 'id' | 'title'>) => {
    // Promises, not mutate's callbacks: once linked, a paper gets another
    // page, and this one's callbacks would be dropped.
    try {
      await link.mutateAsync({ ideaId: idea.id, refs })
      notice(t('library.linked', { idea: idea.title }), {
        type: 'success',
        action: {
          label: t('library.openIdea'),
          onClick: () => useUIStore.getState().openIdea(idea.id),
        },
      })
    } catch (error) {
      toast.error(errorText(error))
    }
  }
  const pick = (idea: Idea) => {
    setOpen(false)
    void linkTo(idea)
  }
  const name = typed.trim() || title
  const create = () => {
    setOpen(false)
    createIdea.mutateAsync(name).then(linkTo, () => undefined) // it says why
  }

  return (
    <Popover
      open={open}
      onOpenChange={next => {
        setOpen(next)
        setTyped('')
      }}
    >
      <PopoverAnchor className="inline-flex">{children}</PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-80 p-0"
        // To the list when its key opened this, else to the menu.
        onCloseAutoFocus={e => e.preventDefault()}
      >
        <ReturnFocus />
        {/* Its own filter would put the new idea before those found. */}
        <Command shouldFilter={false}>
          <CommandInput
            value={typed}
            onValueChange={setTyped}
            placeholder={t('library.findIdea')}
          />
          <CommandList>
            {searchIdeas(ideas, typed).map(idea => (
              <CommandItem
                key={idea.id}
                value={`${idea.title} ${idea.id}`}
                onSelect={() => pick(idea)}
              >
                <span className="truncate">{idea.title}</span>
              </CommandItem>
            ))}
            {/* Always there and always last, whatever is typed: with no idea
                of that name it is the one Enter takes. */}
            <CommandItem
              value={NEW}
              onSelect={create}
              className="sticky bottom-0 rounded-none border-t bg-popover"
            >
              <PlusIcon />
              <span className="truncate">
                {typed.trim() === ''
                  ? t('library.newIdea', { count: refs.length })
                  : t('library.newIdeaNamed', { name })}
              </span>
            </CommandItem>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
