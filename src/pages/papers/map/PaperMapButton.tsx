/** Opens the map around a paper of the Library. */
import { useTranslation } from 'react-i18next'
import { NetworkIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMapStore, type MapOf } from './map-store'

export function PaperMapButton({ paper }: { paper: MapOf }) {
  const { t } = useTranslation()
  const openMap = useMapStore(state => state.open)
  return (
    <Button
      size="sm"
      variant="outline"
      title={t('paperMap.openHint')}
      onClick={() => openMap(paper)}
    >
      <NetworkIcon className="size-3.5" />
      {t('paperMap.open')}
    </Button>
  )
}
