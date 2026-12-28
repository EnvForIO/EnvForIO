/**
 * Beside the picture: the papers on it as a list, those the centre cites and
 * those that cite it, and the selected paper in the place of the list. While
 * citations were never read it says so, and nowhere that there are none.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Segmented } from '@/components/ui/segmented'
import type { LibraryMap, MapPaper } from '@/lib/tauri-bindings'
import { citations, MAP_SORTS, sorted, yearsOf, type MapSort } from './model'
import { shadeOf } from './shade'
import { MapRow } from './MapRow'
import { PaperCard } from './PaperCard'

type Tab = 'near' | 'cites' | 'citedBy'

export function SidePane({
  map,
  width,
  selected,
  pointed,
  onSelect,
  onPoint,
}: {
  map: LibraryMap
  width: number
  selected: string | null
  pointed: string | null
  onSelect: (id: string | null) => void
  onPoint: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const list = useRef<HTMLUListElement>(null)
  const [tab, setTab] = useState<Tab>('near')
  const [sort, setSort] = useState<MapSort>('closeness')

  const years = yearsOf(map.papers)
  const open = map.papers.find(p => p.id === selected)
  const { cites, citedBy } = citations(map, map.centre ?? '')
  const lists: Record<Tab, MapPaper[]> = {
    near: sorted(
      map.papers.filter(p => p.id !== map.centre),
      sort
    ),
    cites,
    citedBy,
  }
  const rows = lists[tab]

  // Back on the row one came from, not at the top of the page.
  const close = () => {
    const id = selected
    onSelect(null)
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id ?? '')}"]`)
        ?.focus()
    )
  }

  return (
    <aside
      aria-label={t('paperMap.pane')}
      style={{ width }}
      className="absolute end-3 top-19 bottom-3 flex flex-col overflow-hidden glass rounded-xl"
      onKeyDown={e => {
        if (e.key === 'Escape' && open) close()
      }}
    >
      {open && (
        <PaperCard
          key={open.id}
          paper={open}
          isCentre={open.id === map.centre}
          hasCitations={map.hasCitations}
          onClose={close}
        />
      )}
      {/* Kept while a paper is open, so the list stays where it was. */}
      <div className={open ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
        <div className="flex flex-col gap-2.5 px-4 pt-3 pb-2">
          {map.hasCitations ? (
            <Segmented
              value={tab}
              onChange={setTab}
              label={t('paperMap.lists')}
              className="w-full [&>label]:flex-1 [&>label]:justify-center"
              options={[
                { value: 'near', label: t('paperMap.tab.near') },
                {
                  value: 'cites',
                  label: t('paperMap.tab.cites', { n: cites.length }),
                },
                {
                  value: 'citedBy',
                  label: t('paperMap.tab.citedBy', { n: citedBy.length }),
                },
              ]}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              {t('paperMap.syncOnce')}
            </p>
          )}
          {tab === 'near' && (
            <div
              role="group"
              aria-label={t('paperMap.sort.label')}
              className="flex items-center gap-3 text-xs text-muted-foreground"
            >
              {t('paperMap.sort.label')}
              {MAP_SORTS.filter(
                by => map.hasCitations || by !== 'citedHere'
              ).map(by => (
                <button
                  key={by}
                  type="button"
                  aria-pressed={sort === by}
                  onClick={() => setSort(by)}
                  className="rounded-sm hover:text-foreground aria-pressed:font-medium aria-pressed:text-foreground"
                >
                  {t(`paperMap.sort.${by}`)}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* A new scroll area for each list: it starts at the top. */}
        <FitScrollArea key={`${tab}-${sort}`} className="min-h-0 flex-1">
          <ul ref={list} className="flex flex-col px-2 pb-4">
            {rows.map(paper => (
              <MapRow
                key={paper.id}
                paper={paper}
                shade={shadeOf(paper.year, years)}
                isLit={pointed === paper.id}
                onSelect={onSelect}
                onPoint={onPoint}
              />
            ))}
          </ul>
          {rows.length === 0 && (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              {t(`paperMap.empty.${tab}`)}
            </p>
          )}
        </FitScrollArea>
      </div>
    </aside>
  )
}
