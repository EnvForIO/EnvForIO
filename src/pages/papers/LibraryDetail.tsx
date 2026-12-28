/**
 * The right column of the Library: the selected paper, or what can be done
 * with several.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import { useSetPapersStatus } from '@/api/zotero'
import { ReadToday } from './PaperActions'
import { PaperDetail } from './PaperDetail'
import { PaperMenu } from './PaperMenu'
import { StatusSelect } from './StatusSelect'
import type { LibraryRow } from './library'
import { EmptyState } from '@/components/ui/empty'

const LISTED = 12 // titles

export function LibraryDetail({
  rows,
  onGone,
}: {
  rows: LibraryRow[]
  onGone: (row: LibraryRow) => void
}) {
  const { t } = useTranslation()
  const setStatus = useSetPapersStatus()
  const row = rows[0]
  if (!row)
    return (
      <EmptyState
        title={t('papers.pickOne')}
        description={t('papers.pickHint')}
      />
    )
  if (rows.length > 1)
    return (
      <div className="flex flex-col gap-4">
        <h2 className="type-item">
          {t('library.selected', { n: rows.length })}
        </h2>
        <div className="flex flex-wrap gap-2">
          <StatusSelect
            // One they all have shows; else it asks for one.
            status={
              rows.every(r => r.paper?.status === row.paper?.status)
                ? (row.paper?.status ?? null)
                : null
            }
            onPick={status =>
              setStatus.mutate(
                { refs: rows, status },
                { onError: error => toast.error(errorText(error)) }
              )
            }
            placeholder={t('library.setStatus')}
            canClear={rows.some(r => r.paper?.status)}
          />
          <ReadToday refs={rows} />
          <PaperMenu refs={rows} title={row.title || t('library.untitled')} />
        </div>
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {rows.slice(0, LISTED).map(r => (
            <li key={r.id} className="truncate">
              {r.title || t('library.untitled')}
            </li>
          ))}
          {rows.length > LISTED && (
            <li>{t('library.andMore', { n: rows.length - LISTED })}</li>
          )}
        </ul>
      </div>
    )
  return (
    <PaperDetail
      id={row.paperId}
      zoteroKey={row.zoteroKey}
      // What is in Zotero stays in the list and stays selected.
      onDeleted={() => row.zoteroKey === null && onGone(row)}
    />
  )
}
