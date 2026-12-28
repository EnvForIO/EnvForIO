/**
 * Opens the map of a paper: the only thing other pages need from this
 * folder. Works for a paper of the library and for an item of Zotero.
 */
import { useTranslation } from 'react-i18next'
import { NetworkIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/store/ui-store'
import { useMapStore } from './map-store'

export function PaperMapButton({
  paper,
  onReturn,
}: {
  paper: {
    id?: number
    doi: string | null
    arxivId: string | null
    title: string
  }
  /** Where Back leads. Default: this paper in the library. */
  onReturn?: () => void
}) {
  const { t } = useTranslation()
  const openMap = useMapStore(state => state.open)
  const { id, doi, arxivId, title } = paper
  const toLibrary = () => {
    const { openPaper, openPage } = useUIStore.getState()
    if (id === undefined) openPage('papers')
    else openPaper(id)
  }
  return (
    <Button
      size="sm"
      variant="outline"
      title={t('paperMap.openHint')}
      onClick={() =>
        openMap({ workId: null, doi, arxivId, title }, onReturn ?? toLibrary)
      }
    >
      <NetworkIcon className="size-3.5" />
      {t('paperMap.open')}
    </Button>
  )
}
