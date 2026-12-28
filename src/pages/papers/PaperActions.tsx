/**
 * What can be done with papers of the Library: open them in Zotero, where
 * reading happens, copy BibTeX, and link them to an idea. Linking makes
 * EnvForIO's own record of a paper that is only in Zotero.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpenIcon,
  ClipboardCopyIcon,
  ExternalLinkIcon,
  LightbulbIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { useIdeas } from '@/api/ideas'
import { errorText } from '@/api/papers'
import {
  copyLibraryBibtex,
  openInZotero,
  useLinkToIdea,
  useZoteroItem,
  type LibraryRef,
} from '@/api/zotero'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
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

/** The row of buttons on one paper; those for Zotero only if it is there. */
export function PaperActions({
  paper,
  children,
}: {
  paper: LibraryRef
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const key = paper.zoteroKey
  const { data } = useZoteroItem(key)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {key && data?.item.hasPdf && (
        <Button size="sm" onClick={() => void openInZotero(key, 'Pdf')}>
          <BookOpenIcon className="size-3.5" />
          {t('zotero.openPdf')}
        </Button>
      )}
      {key && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void openInZotero(key, 'Item')}
        >
          <ExternalLinkIcon className="size-3.5" />
          {t('zotero.show')}
        </Button>
      )}
      <LinkToIdea refs={[paper]} />
      {children}
    </div>
  )
}

export function CopyBibtex({
  refs,
  iconOnly = false,
}: {
  refs: LibraryRef[]
  iconOnly?: boolean
}) {
  const { t } = useTranslation()
  return (
    <Button
      size={iconOnly ? 'icon-sm' : 'sm'}
      variant={iconOnly ? 'ghost' : 'outline'}
      aria-label={t('papers.copyBibtex')}
      title={iconOnly ? t('papers.copyBibtex') : undefined}
      onClick={() =>
        copyLibraryBibtex(refs).then(
          () => toast.success(t('papers.copied')),
          (error: unknown) => toast.error(errorText(error))
        )
      }
    >
      <ClipboardCopyIcon className="size-3.5" />
      {!iconOnly && t('papers.copyBibtex')}
    </Button>
  )
}

export function LinkToIdea({ refs }: { refs: LibraryRef[] }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { data: ideas = [] } = useIdeas(NO_FILTER)
  const link = useLinkToIdea()

  const linkTo = (idea: Idea) => {
    setOpen(false)
    // A promise, not mutate's callbacks: once linked, a paper gets another
    // page, and this one's callbacks would be dropped.
    link.mutateAsync({ ideaId: idea.id, refs }).then(
      () => toast.success(t('library.linked', { idea: idea.title })),
      (error: unknown) => toast.error(errorText(error))
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <LightbulbIcon className="size-3.5" />
          {t('library.linkToIdea')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={t('library.findIdea')} />
          <CommandList>
            <CommandEmpty>{t('library.noIdeas')}</CommandEmpty>
            {ideas.map(idea => (
              <CommandItem
                key={idea.id}
                value={`${idea.title} ${idea.id}`}
                onSelect={() => linkTo(idea)}
              >
                <span className="truncate">{idea.title}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
