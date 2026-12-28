/** The selected paper of a map, with what one can do with it. */
import { useTranslation } from 'react-i18next'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  ExternalLinkIcon,
  LibraryIcon,
  LocateFixedIcon,
} from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { toast } from 'sonner'
import { openInZotero } from '@/api/paper-map'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Button } from '@/components/ui/button'
import type { MapPaper, OwnedPaper } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { useMapStore } from './map-store'
import { targetOf } from './model'
import { OwnMark } from './OwnMark'

const NAMED = 6 // authors; some papers have a thousand

export function PaperCard({
  paper,
  own,
  isCentre,
  onClose,
}: {
  paper: MapPaper
  own: OwnedPaper | undefined
  isCentre: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const centre = useMapStore(state => state.centre)
  const openPaper = useUIStore(state => state.openPaper)
  const { paperId, zoteroKey } = own ?? { paperId: null, zoteroKey: null }
  const more = paper.authors.length - NAMED
  const authors = paper.authors.slice(0, NAMED).join(', ')
  return (
    <>
      <div className="px-2 pt-3">
        <Button size="sm" variant="ghost" autoFocus onClick={onClose}>
          <ArrowLeftIcon className="size-4" />
          {t('paperMap.backToList')}
        </Button>
      </div>
      <FitScrollArea className="min-h-0 flex-1">
        <article className="flex flex-col gap-3 px-5 pt-2 pb-6 select-text">
          <h2 className="text-base/6 font-semibold">{paper.title}</h2>
          <div className="flex flex-col gap-1 text-[13px]/5 text-muted-foreground">
            {authors !== '' && (
              <p>
                {more > 0 ? t('paperMap.andMore', { authors, more }) : authors}
              </p>
            )}
            <p>{[paper.venue, paper.year].filter(Boolean).join(', ')}</p>
            <p>{t('paperMap.cited', { count: paper.cited })}</p>
            {own && (
              <p className="flex items-center gap-1.5 text-foreground">
                <OwnMark ownership={own.hasNotes ? 'notes' : 'library'} />
                {t(`paperMap.own.${own.hasNotes ? 'notes' : 'library'}`)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!isCentre && (
              <Button size="sm" onClick={() => centre(targetOf(paper))}>
                <LocateFixedIcon className="size-3.5" />
                {t('paperMap.centreHere')}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void openUrl(paper.url)}
            >
              <ExternalLinkIcon className="size-3.5" />
              {t('paperMap.openPage')}
            </Button>
            {zoteroKey !== null && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void openInZotero(zoteroKey).catch(() =>
                    toast.error(t('paperMap.zoteroFailed'))
                  )
                }
              >
                <BookOpenIcon className="size-3.5" />
                {t('paperMap.openInZotero')}
              </Button>
            )}
            {paperId !== null && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => openPaper(paperId)}
              >
                <LibraryIcon className="size-3.5" />
                {t('paperMap.openInLibrary')}
              </Button>
            )}
          </div>
          <section>
            <h3 className="mb-1 text-sm font-semibold">
              {t('papers.abstract')}
            </h3>
            <p className="text-[13px]/5 text-pretty text-foreground/85">
              {paper.summary || t('paperMap.noAbstract')}
            </p>
          </section>
        </article>
      </FitScrollArea>
    </>
  )
}
