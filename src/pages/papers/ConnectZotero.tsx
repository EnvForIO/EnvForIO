/**
 * The offer to connect Zotero: what it does, one button, and help when it
 * did not work. The whole page while the Library is empty, else a strip
 * above the papers added by hand.
 */
import { useTranslation } from 'react-i18next'
import { Loader2Icon } from 'lucide-react'
import { useTextsRead } from '@/api/sentences'
import { useSyncZotero } from '@/api/zotero'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { useLibraryStore } from '@/store/library-store'
import { SyncProblem } from './SyncProblem'

export function ConnectZotero({
  wholePage = false,
  onNotNow,
}: {
  wholePage?: boolean
  onNotNow: () => void
}) {
  const { t } = useTranslation()
  const connect = useSyncZotero()
  const connecting = useLibraryStore(state => state.syncing)
  const problem = useLibraryStore(state => state.outcome?.status.state)
  const texts = useTextsRead(connecting)
  const failed = problem !== undefined && problem !== 'Ready'

  const buttons = (
    <div className="flex items-center gap-2">
      <Button size="sm" onClick={connect} disabled={connecting}>
        {connecting && <Loader2Icon className="size-3.5 animate-spin" />}
        {connecting
          ? texts
            ? t('zotero.readingTexts', { ...texts })
            : t('zotero.connecting')
          : failed
            ? t('zotero.tryAgain')
            : t('zotero.connect')}
      </Button>
      <Button size="sm" variant="ghost" onClick={onNotNow}>
        {wholePage ? t('zotero.byHand') : t('zotero.notNow')}
      </Button>
    </div>
  )
  if (wholePage)
    return (
      <div className="pane">
        <EmptyState
          title={t('zotero.offer')}
          description={t('zotero.offerText')}
        >
          <div className="flex max-w-90 flex-col items-center gap-4">
            {failed && (
              <div className="rounded-md bg-muted p-3 text-start">
                <SyncProblem state={problem} />
              </div>
            )}
            {buttons}
          </div>
        </EmptyState>
      </div>
    )
  return (
    <div className="flex flex-col gap-3 rounded-md bg-muted p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{t('zotero.offer')}</h2>
        <p className="text-sm text-muted-foreground">{t('zotero.offerText')}</p>
      </div>
      {failed && <SyncProblem state={problem} />}
      {buttons}
    </div>
  )
}
