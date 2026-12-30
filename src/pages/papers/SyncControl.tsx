/**
 * The Sync button with when it last ran and what that changed, and a menu
 * for the rare things: a paper by hand, disconnecting. Nothing here syncs
 * by itself, and an old copy is not a problem to point out.
 */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EllipsisIcon, PlusIcon, RefreshCwIcon, UnplugIcon } from 'lucide-react'
import type { TFunction } from 'i18next'
import { useTextsRead } from '@/api/sentences'
import { useDisconnectZotero, useSyncZotero } from '@/api/zotero'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useLibraryStore, type SyncOutcome } from '@/store/library-store'
import { syncedAt } from './format'
import { fullMoment } from '@/lib/day-label'
import { tip } from '@/lib/tip'
import { inRow } from '@/i18n/words'

/** "12 new, 3 updated, 1 removed", without what did not happen. */
function changesText(outcome: SyncOutcome | null, t: TFunction): string | null {
  const changes = outcome?.status.changes
  if (!changes) return null
  if (outcome.first)
    return t('zotero.connected', { count: outcome.status.itemCount })
  const parts = (['added', 'updated', 'removed'] as const)
    .filter(kind => changes[kind] > 0)
    .map(kind => t(`zotero.changes.${kind}`, { n: changes[kind] }))
  return parts.length === 0 ? t('zotero.noChanges') : inRow(...parts)
}

export function SyncControl({
  readAt,
  onAddByHand,
}: {
  readAt: string
  onAddByHand: () => void
}) {
  const { t } = useTranslation()
  const sync = useSyncZotero()
  const disconnect = useDisconnectZotero()
  const syncing = useLibraryStore(state => state.syncing)
  const outcome = useLibraryStore(state => state.outcome)
  const includeBelow = useLibraryStore(state => state.includeBelow)
  const toggleBelow = useLibraryStore(state => state.toggleBelow)
  const changed = changesText(outcome, t)
  const adding = useRef(false)
  const texts = useTextsRead(syncing)

  return (
    <div className="ms-auto flex shrink-0 items-center gap-2">
      <div className="text-end text-xs/4 text-muted-foreground tabular-nums">
        <p {...tip(fullMoment(Date.parse(readAt)))}>
          {t('zotero.lastSynced', { at: syncedAt(readAt) })}
        </p>
        <p role="status" className="text-foreground empty:hidden">
          {changed}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={sync}
        disabled={syncing}
        title={t('zotero.syncHint')}
      >
        <RefreshCwIcon className={cn('size-3.5', syncing && 'animate-spin')} />
        {syncing
          ? texts
            ? t('zotero.readingTexts', { ...texts })
            : t('zotero.syncing')
          : t('zotero.sync')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={t('library.more')}>
            <EllipsisIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={e => {
            // Only now: an open menu would take the focus back from the row.
            if (!adding.current) return
            adding.current = false
            e.preventDefault()
            onAddByHand()
          }}
        >
          <DropdownMenuItem onSelect={() => (adding.current = true)}>
            <PlusIcon />
            {t('library.addByHand')}
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem
            checked={includeBelow}
            onCheckedChange={toggleBelow}
          >
            {t('library.includeBelow')}
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem onSelect={() => void disconnect()}>
            <UnplugIcon />
            {t('zotero.disconnect')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
