/**
 * The offer to connect Zotero: what it does, one button, and help when it
 * did not work. The whole page while the Library is empty, else a strip
 * above the papers added by hand.
 */
import { useTranslation } from 'react-i18next'
import { Loader2Icon } from 'lucide-react'
import { useSyncZotero } from '@/api/zotero'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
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
  const failed = problem !== undefined && problem !== 'Ready'

  const box = (
    <div
      className={cn(
        'flex flex-col',
        wholePage ? 'w-full max-w-md gap-5' : 'gap-3 rounded-md bg-muted p-4'
      )}
    >
      <div className="flex flex-col gap-1">
        <h2
          className={
            wholePage
              ? 'text-[22px]/[30px] font-semibold tracking-tight'
              : 'text-sm font-semibold'
          }
        >
          {t('zotero.offer')}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t('zotero.offerText')}
        </p>
      </div>
      {failed && (
        <div className={cn(wholePage && 'rounded-md bg-muted p-3')}>
          <SyncProblem state={problem} />
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={connect} disabled={connecting}>
          {connecting && <Loader2Icon className="size-3.5 animate-spin" />}
          {connecting
            ? t('zotero.connecting')
            : failed
              ? t('zotero.tryAgain')
              : t('zotero.connect')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          onClick={onNotNow}
        >
          {wholePage ? t('zotero.byHand') : t('zotero.notNow')}
        </Button>
      </div>
    </div>
  )
  if (!wholePage) return box
  // A little above the middle, where the eye expects it.
  return (
    <div className="flex h-full items-center justify-center px-8 pb-[12vh]">
      {box}
    </div>
  )
}
