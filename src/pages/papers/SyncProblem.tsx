/**
 * Why Zotero could not be read and what to do about it, shown only after a
 * click on Connect or Sync.
 */
import { useTranslation } from 'react-i18next'
import type { ZoteroState } from '@/lib/tauri-bindings'

export function SyncProblem({ state }: { state: ZoteroState }) {
  const { t } = useTranslation()
  return (
    <div role="status" className="flex flex-col gap-0.5 text-sm">
      <p className="font-medium">{t(`zotero.problem.${state}.title`)}</p>
      <p className="leading-relaxed text-muted-foreground">
        {t(`zotero.problem.${state}.help`)}
      </p>
    </div>
  )
}
