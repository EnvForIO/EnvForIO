/**
 * Beside the picture: the papers on it as a list, the works before and after
 * them, and the selected paper in the place of the list.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Segmented } from '@/components/ui/segmented'
import type { PaperMap, SharedPaper } from '@/lib/tauri-bindings'
import { MAP_SORTS, ownershipOf, sorted, yearsOf, type MapSort } from './model'
import { shadeOf } from './shade'
import { MapRow } from './MapRow'
import { PaperCard } from './PaperCard'

type Tab = 'near' | 'earlier' | 'later'

interface Row {
  paper: SharedPaper['paper']
  detail: string
}

export function SidePane({
  map: { content, owned },
  width,
  selected,
  pointed,
  onSelect,
  onPoint,
}: {
  map: PaperMap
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

  const all = [
    content.centre,
    ...content.near.map(n => n.paper),
    ...content.earlier.map(s => s.paper),
    ...content.later.map(s => s.paper),
  ]
  const years = yearsOf(content)
  const open = all.find(p => p.workId === selected)

  const cited = (count: number) => t('paperMap.cited', { count })
  const rows: Record<Tab, () => Row[]> = {
    near: () =>
      sorted(content.near, sort).map(({ paper }) => ({
        paper,
        detail: cited(paper.cited),
      })),
    earlier: () =>
      content.earlier.map(({ paper, count }) => ({
        paper,
        detail: t('paperMap.citedHere', { count }),
      })),
    later: () =>
      content.later.map(({ paper, count }) => ({
        paper,
        detail: t('paperMap.citesHere', { count }),
      })),
  }

  // Back on the row one came from, not at the top of the page.
  const close = () => {
    const id = selected
    onSelect(null)
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(`[data-row="${id ?? ''}"]`)
        ?.focus()
    )
  }

  return (
    <aside
      aria-label={t('paperMap.pane')}
      style={{ width }}
      className="absolute end-3 top-16 bottom-3 flex flex-col overflow-hidden rounded-xl border border-border/70 bg-background/95 backdrop-blur-md shadow-[0_8px_30px_-12px_rgb(0_0_0/0.18)]"
      onKeyDown={e => {
        if (e.key === 'Escape' && open) close()
      }}
    >
      {open && (
        <PaperCard
          key={open.workId}
          paper={open}
          own={owned.find(o => o.workId === open.workId)}
          isCentre={open === content.centre}
          onClose={close}
        />
      )}
      {/* Kept while a paper is open, so the list stays where it was. */}
      <div className={open ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
        <div className="flex flex-col gap-2.5 px-4 pt-3 pb-2">
          <Segmented
            value={tab}
            onChange={setTab}
            label={t('paperMap.lists')}
            className="w-full [&>label]:flex-1 [&>label]:justify-center"
            options={[
              { value: 'near', label: t('paperMap.tab.near') },
              { value: 'earlier', label: t('paperMap.tab.earlier') },
              { value: 'later', label: t('paperMap.tab.later') },
            ]}
          />
          {tab === 'near' ? (
            <div
              role="group"
              aria-label={t('paperMap.sort.label')}
              className="flex items-center gap-3 text-xs text-muted-foreground"
            >
              {t('paperMap.sort.label')}
              {MAP_SORTS.map(by => (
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
          ) : (
            <p className="text-xs text-muted-foreground">
              {t(`paperMap.hint.${tab}`)}
            </p>
          )}
        </div>
        {/* A new scroll area for each list: it starts at the top. */}
        <FitScrollArea key={`${tab}-${sort}`} className="min-h-0 flex-1">
          <ul ref={list} className="flex flex-col px-2 pb-4">
            {rows[tab]().map(({ paper, detail }) => (
              <MapRow
                key={paper.workId}
                paper={paper}
                detail={detail}
                shade={shadeOf(paper.year, years)}
                ownership={ownershipOf(owned, paper.workId)}
                isLit={pointed === paper.workId}
                onSelect={onSelect}
                onPoint={onPoint}
              />
            ))}
          </ul>
          {rows[tab]().length === 0 && (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              {t(`paperMap.empty.${tab}`)}
            </p>
          )}
        </FitScrollArea>
      </div>
    </aside>
  )
}
