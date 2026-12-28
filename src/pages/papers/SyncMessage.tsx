/**
 * The line under the Library's toolbar, when there is something to say about
 * the last sync: why it did not work, which groups it could not read, or that
 * the groups were never read. The list below stays as it is.
 */
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ZoteroStatus } from '@/lib/tauri-bindings'
import { useLibraryStore } from '@/store/library-store'
import { SyncProblem } from './SyncProblem'

function Band({
  children,
  onDismiss,
}: {
  children: React.ReactNode
  onDismiss?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-start gap-3 rounded-md bg-muted px-3 py-2 text-sm">
      {children}
      {onDismiss && (
        <Button
          size="icon-sm"
          variant="ghost"
          className="ms-auto"
          aria-label={t('library.dismiss')}
          onClick={onDismiss}
        >
          <XIcon className="size-4" />
        </Button>
      )}
    </div>
  )
}

export function SyncMessage({ status }: { status: ZoteroStatus }) {
  const { t } = useTranslation()
  const outcome = useLibraryStore(state => state.outcome?.status)
  const syncing = useLibraryStore(state => state.syncing)
  const dismiss = useLibraryStore(state => state.dismissOutcome)

  if (outcome && outcome.state !== 'Ready')
    return (
      <Band onDismiss={dismiss}>
        <SyncProblem state={outcome.state} />
      </Band>
    )
  if (outcome?.groupsMissing)
    return (
      <Band onDismiss={dismiss}>
        <p role="status">{t('zotero.groupsUnread')}</p>
      </Band>
    )
  if (outcome && outcome.behind.length > 0)
    return (
      <Band onDismiss={dismiss}>
        <div role="status" className="flex min-w-0 flex-col gap-0.5">
          <p className="font-medium text-pretty">
            {t('zotero.behind', { names: outcome.behind.join(', ') })}
          </p>
          <p className="text-muted-foreground">{t('zotero.behindHelp')}</p>
        </div>
      </Band>
    )
  // Read before EnvForIO knew groups: until the next sync, see migration 0026.
  if (status.groupsMissing && !syncing)
    return (
      <Band>
        <p className="text-muted-foreground">{t('zotero.syncOnce')}</p>
      </Band>
    )
  return null
}
