/**
 * The foot of the palette: what the keys do, and how recent the texts of the
 * papers are that were searched.
 */
import { useTranslation } from 'react-i18next'
import { useZoteroStatus } from '@/api/zotero'
import { Kbd } from '@/components/ui/kbd'
import { useCommandContext } from '@/hooks/use-command-context'
import { executeCommand } from '@/lib/commands'
import { syncedAt } from '@/pages/papers/format'
import { useUIStore } from '@/store/ui-store'

export function PaletteFoot({
  hasSentence,
  isSearching,
  papersReadAt,
}: {
  hasSentence: boolean
  isSearching: boolean
  papersReadAt: string | null
}) {
  const { t } = useTranslation()
  const hints = [
    { keys: ['↑', '↓'], text: t('commandPalette.keyMove') },
    { keys: ['Enter'], text: t('commandPalette.keyOpen') },
    ...(hasSentence
      ? [{ keys: ['Ctrl', 'C'], text: t('commandPalette.keyCopy') }]
      : []),
    { keys: ['Esc'], text: t('commandPalette.keyClose') },
  ]
  return (
    <div className="flex h-10 shrink-0 items-center gap-4 border-t px-4 text-xs text-muted-foreground">
      {hints.map(({ keys, text }) => (
        <span key={text} className="flex shrink-0 items-center gap-1">
          {keys.map(key => (
            <Kbd key={key}>{key}</Kbd>
          ))}
          {text}
        </span>
      ))}
      {isSearching && <Papers readAt={papersReadAt} />}
    </div>
  )
}

function Papers({ readAt }: { readAt: string | null }) {
  const { t } = useTranslation()
  const context = useCommandContext()
  const { data: zotero } = useZoteroStatus()
  if (!zotero?.readAt) return null // not connected: there is nothing to say
  if (readAt)
    return (
      <span className="ms-auto truncate">
        {t('commandPalette.papersAsOf', { at: syncedAt(readAt) })}
      </span>
    )
  // From before EnvForIO kept the texts, or the index was lost.
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={() => {
        useUIStore.getState().setCommandPaletteOpen(false)
        void executeCommand('sync-zotero', context)
      }}
      className="ms-auto truncate rounded-sm text-primary hover:underline"
    >
      {t('commandPalette.papersUnread')}
    </button>
  )
}
