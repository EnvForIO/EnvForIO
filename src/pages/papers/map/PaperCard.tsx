/** The selected paper of a map, with what one can do with it. */
import { useTranslation } from 'react-i18next'
import {
  ListIcon,
  BookOpenIcon,
  LibraryIcon,
  LocateFixedIcon,
} from 'lucide-react'
import { usePaper } from '@/api/papers'
import { openInZotero, useZoteroItem } from '@/api/zotero'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Button } from '@/components/ui/button'
import type { MapPaper } from '@/lib/tauri-bindings'
import { useMapStore } from './map-store'
import { paperIdOf } from './model'
import { OwnMark } from './OwnMark'
import { openInLibrary } from './open-in-library'
import { inRow } from '@/i18n/words'

const NAMED = 6 // authors; some papers have a thousand

export function PaperCard({
  paper,
  isCentre,
  hasCitations,
  onClose,
}: {
  paper: MapPaper
  isCentre: boolean
  hasCitations: boolean // else nobody knows yet who cites it
  onClose: () => void
}) {
  const { t } = useTranslation()
  const openMap = useMapStore(state => state.open)
  const paperId = paperIdOf(paper.id)
  const { data: own } = usePaper(paperId)
  const { data: found } = useZoteroItem(paperId === null ? paper.id : null)
  const summary = own?.summary ?? found?.summary
  const more = paper.authors.length - NAMED
  const authors = paper.authors.slice(0, NAMED).join(', ')
  return (
    <>
      <div className="px-2 pt-3">
        <Button size="sm" variant="ghost" autoFocus onClick={onClose}>
          <ListIcon className="size-4" />
          {t('paperMap.backToList')}
        </Button>
      </div>
      <FitScrollArea className="min-h-0 flex-1">
        <article className="flex flex-col gap-3 px-5 pt-2 pb-6 select-text">
          <h2 className="text-base/6 font-semibold">{paper.title}</h2>
          <div className="flex flex-col gap-1 text-ui/5 text-muted-foreground">
            {authors !== '' && (
              <p>
                {more > 0 ? t('paperMap.andMore', { authors, more }) : authors}
              </p>
            )}
            <p>{inRow(paper.venue, paper.year)}</p>
            {hasCitations && (
              <p>{t('paperMap.citedHere', { count: paper.citedHere })}</p>
            )}
            {paper.hasNotes && (
              <p className="flex items-center gap-1.5 text-foreground">
                <OwnMark />
                {t('paperMap.withNotes')}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!isCentre && (
              <Button size="sm" onClick={() => openMap(paper)}>
                <LocateFixedIcon className="size-3.5" />
                {t('paperMap.centreHere')}
              </Button>
            )}
            {found?.item.hasPdf && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openInZotero(paper.id, 'Pdf')}
              >
                <BookOpenIcon className="size-3.5" />
                {t(`zotero.open.${found.item.fileType ?? 'Pdf'}`)}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => openInLibrary(paper.id)}
            >
              <LibraryIcon className="size-3.5" />
              {t('paperMap.openInLibrary')}
            </Button>
          </div>
          {summary && (
            <section>
              <h3 className="mb-1 text-sm font-semibold">
                {t('papers.abstract')}
              </h3>
              <p className="text-ui/5 text-pretty text-foreground/85">
                {summary}
              </p>
            </section>
          )}
        </article>
      </FitScrollArea>
    </>
  )
}
