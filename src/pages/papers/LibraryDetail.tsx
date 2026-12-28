/**
 * The right column of the Library: the selected paper, or what can be done
 * with several.
 */
import { useTranslation } from 'react-i18next'
import { ItemDetail } from './ItemDetail'
import { CopyBibtex, LinkToIdea } from './PaperActions'
import { PaperDetail } from './PaperDetail'
import type { LibraryRow } from './library'

const LISTED = 12 // titles

export function LibraryDetail({
  rows,
  onGone,
}: {
  rows: LibraryRow[]
  onGone: () => void
}) {
  const { t } = useTranslation()
  const row = rows[0]
  if (!row)
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        {t('papers.pickOne')}
      </p>
    )
  if (rows.length > 1)
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-[22px]/[30px] font-semibold tracking-tight">
          {t('library.selected', { n: rows.length })}
        </h2>
        <div className="flex flex-wrap gap-2">
          <CopyBibtex refs={rows} />
          <LinkToIdea refs={rows} />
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
  if (row.paperId !== null)
    return (
      <PaperDetail
        id={row.paperId}
        // What is in Zotero stays in the list and stays selected.
        onDeleted={() => row.zoteroKey === null && onGone()}
      />
    )
  return <ItemDetail key={row.id} itemKey={row.id} />
}
