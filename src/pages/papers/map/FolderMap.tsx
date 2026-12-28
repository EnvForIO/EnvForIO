/**
 * The papers of the list beside it as a map: which cite each other and which
 * are about the same thing. It fills the Library's right pane while no paper
 * is open there. A click picks a paper, in the list too, and shows shortly
 * what it is; its page is one more click away.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpenIcon, NetworkIcon, PanelRightOpenIcon } from 'lucide-react'
import { useLibraryMap } from '@/api/library-map'
import { openInZotero } from '@/api/zotero'
import { Button } from '@/components/ui/button'
import type { LibraryMap } from '@/lib/tauri-bindings'
import type { LibraryRow } from '../library'
import { useMapStore } from './map-store'
import { MapCanvas } from './MapCanvas'
import { bylineOf, citations } from './model'

const CAPTION = 44 // px
const PICKED = 170 // px of the map under the picked paper

export function FolderMap({
  name,
  rows,
  selected,
  onSelect,
  onOpen,
}: {
  name: string
  rows: LibraryRow[]
  selected: string | null
  onSelect: (id: string | null) => void
  onOpen: () => void // the page of the selected paper
}) {
  const { t } = useTranslation()
  const [pointed, setPointed] = useState<string | null>(null)
  const { data: map } = useLibraryMap({
    keys: rows.flatMap(r => r.zoteroKey ?? []),
    paperIds: rows.flatMap(r =>
      r.zoteroKey === null ? (r.paperId ?? []) : []
    ),
  })
  if (!map) return null
  const row = rows.find(r => r.id === selected)
  const cited = map.links.filter(link => link.cites).length
  return (
    <section
      aria-label={t('paperMap.of', { name })}
      className="relative h-full overflow-hidden"
    >
      {map.papers.length > 0 && (
        <MapCanvas
          map={map}
          isFast
          top={CAPTION}
          bottom={row && PICKED}
          selected={row?.id ?? null}
          pointed={pointed}
          onSelect={onSelect}
          onPoint={setPointed}
        />
      )}
      {/* Which papers these are and how many, the list beside it says. */}
      <p className="truncate px-5 pt-4 text-xs text-muted-foreground">
        {map.total > map.papers.length
          ? t('paperMap.countsOf', {
              papers: map.papers.length,
              all: map.total,
            })
          : map.hasCitations
            ? t('paperMap.counts', { count: cited })
            : t('paperMap.syncOnce')}
      </p>
      {row && <Picked row={row} map={map} onOpen={onOpen} />}
    </section>
  )
}

/** The selected paper in short, at the bottom of the map. */
function Picked({
  row,
  map,
  onOpen,
}: {
  row: LibraryRow
  map: LibraryMap
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const openMap = useMapStore(state => state.open)
  // A large folder has more papers than its map: this one may not be on it.
  const isOnMap = map.papers.some(p => p.id === row.id)
  const { cites, citedBy } = citations(map, row.id)
  const key = row.zoteroKey
  return (
    <article className="absolute inset-x-4 bottom-11 mx-auto flex max-w-xl flex-col gap-2.5 glass rounded-xl px-4 py-3">
      <div>
        <h3 className="line-clamp-2 text-sm/5 font-semibold">{row.title}</h3>
        <p className="truncate text-xs/5 text-muted-foreground">
          {bylineOf(row)}
        </p>
        {map.hasCitations && isOnMap && (
          <p className="text-xs/5 text-muted-foreground">
            {cites.length + citedBy.length === 0
              ? t('paperMap.noTies')
              : t('paperMap.tiesHere', {
                  cites: cites.length,
                  citedBy: citedBy.length,
                })}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={onOpen}>
          <PanelRightOpenIcon className="size-3.5" />
          {t('paperMap.details')}
        </Button>
        {key && row.hasPdf && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openInZotero(key, 'Pdf')}
          >
            <BookOpenIcon className="size-3.5" />
            {t(`zotero.open.${row.fileType ?? 'Pdf'}`)}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          title={t('paperMap.openHint')}
          onClick={() => openMap(row)}
        >
          <NetworkIcon className="size-3.5" />
          {t('paperMap.centreHere')}
        </Button>
      </div>
    </article>
  )
}
