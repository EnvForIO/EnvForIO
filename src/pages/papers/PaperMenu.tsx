/**
 * The "..." beside a paper's buttons, for what is needed less often: show it
 * in Zotero, link it to an idea, copy its BibTeX. Also for several papers.
 */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ClipboardCopyIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  LightbulbIcon,
} from 'lucide-react'
import { openInZotero, type LibraryRef } from '@/api/zotero'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useLibraryStore } from '@/store/library-store'
import { copyBibtex } from './copy-bibtex'
import { LinkToIdea } from './LinkToIdea'
import { useHasKeys } from './use-paper-keys'

export function PaperMenu({
  refs,
  title,
  canCite = true,
}: {
  refs: LibraryRef[]
  title: string // of the (first) paper
  canCite?: boolean // not a file without details
}) {
  const { t } = useTranslation()
  const setLinking = useLibraryStore(state => state.setLinking)
  const hasKeys = useHasKeys()
  const linkNext = useRef(false)
  const key = refs.length === 1 ? (refs[0]?.zoteroKey ?? null) : null
  return (
    <LinkToIdea refs={refs} title={title}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('library.more')}
            title={t('library.more')}
          >
            <EllipsisIcon className="block! size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          onCloseAutoFocus={() => {
            // After the menu has given the focus back, or it would close the
            // choice of ideas at once.
            if (linkNext.current) setTimeout(() => setLinking(true))
            linkNext.current = false
          }}
        >
          {key !== null && (
            <DropdownMenuItem onSelect={() => void openInZotero(key, 'Item')}>
              <ExternalLinkIcon />
              {t('zotero.show')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => (linkNext.current = true)}>
            <LightbulbIcon />
            {t('library.linkToIdea')}
            {hasKeys && <DropdownMenuShortcut>I</DropdownMenuShortcut>}
          </DropdownMenuItem>
          {canCite && (
            <DropdownMenuItem onSelect={() => void copyBibtex(refs)}>
              <ClipboardCopyIcon />
              {t('papers.copyBibtex')}
              {hasKeys && <DropdownMenuShortcut>B</DropdownMenuShortcut>}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </LinkToIdea>
  )
}
