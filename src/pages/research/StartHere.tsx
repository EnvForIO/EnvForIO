/** What to do first, in the place of the ideas while there are none. */
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { useUIStore } from '@/store/ui-store'

export function StartHere({ alone }: { alone: boolean }) {
  const { t } = useTranslation()
  const openPage = useUIStore(state => state.openPage)
  return (
    <EmptyState
      title={t('research.start.title')}
      description={t('research.start.text')}
      inFlow={!alone}
    >
      <Button size="sm" onClick={() => openPage('ideas')}>
        {t('research.start.idea')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => openPage('papers')}>
        {t('research.start.library')}
      </Button>
    </EmptyState>
  )
}
