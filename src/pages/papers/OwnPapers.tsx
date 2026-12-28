/**
 * The Library without Zotero: paste a DOI or arXiv link (or type a title)
 * on top, filter by reading status or search, then the list on the left and
 * the selected paper on the right. Offers to connect Zotero until the user
 * says "Not now"; with no papers yet, the offer is the whole page.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchIcon } from 'lucide-react'
import { usePaperCounts, usePapers } from '@/api/papers'
import { FilterChip } from '@/components/FilterChip'
import { ListDetail } from '@/components/ListDetail'
import { Button } from '@/components/ui/button'
import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import type { ReadingStatus } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { AddPaperRow } from './AddPaperRow'
import { ConnectZotero } from './ConnectZotero'
import { PaperDetail } from './PaperDetail'
import { PaperRow } from './PaperRow'
import { READING_COLOR, READING_STATUSES } from './format'

const NOT_NOW_KEY = 'zotero-not-now'

function savedNotNow(): boolean {
  try {
    return localStorage.getItem(NOT_NOW_KEY) === 'yes'
  } catch {
    return false
  }
}

interface Shown {
  status: ReadingStatus | null
  search: string
  id: number | null // the selected paper
}
const EVERYTHING: Shown = { status: null, search: '', id: null }

export function OwnPapers() {
  const { t } = useTranslation()
  // A linked paper goes before what was chosen here, also when the link is
  // followed while this page is open, and shows whatever the filters were.
  const linkedId = useUIStore(state => state.focusPaperId)
  const leaveLinked = useLibraryStore(state => state.leaveLinked)
  const [chosen, setChosen] = useState<Shown>(EVERYTHING)
  const shown = linkedId === null ? chosen : { ...EVERYTHING, id: linkedId }
  const { status, search, id: selected } = shown
  const change = (next: Partial<Shown>) => {
    setChosen({ ...shown, ...next })
    leaveLinked()
  }
  const [notNow, setNotNow] = useState(savedNotNow)
  const { data: papers = [] } = usePapers({
    status,
    search: search.trim() === '' ? null : search.trim(),
  })
  const { data: counts } = usePaperCounts()
  if (!counts) return null

  const offerZotero = (offer: boolean) => {
    setNotNow(!offer)
    try {
      localStorage.setItem(NOT_NOW_KEY, offer ? 'no' : 'yes')
    } catch {
      // Only a convenience: without storage the offer comes back.
    }
  }
  if (!notNow && counts.all === 0)
    return <ConnectZotero wholePage onNotNow={() => offerZotero(false)} />
  const statusCount = new Map(counts.byStatus)

  return (
    <div className="flex h-full flex-col gap-3 px-8 pt-4">
      {!notNow && <ConnectZotero onNotNow={() => offerZotero(false)} />}
      <AddPaperRow onAdded={paper => change({ id: paper.id })} />
      <div className="flex flex-wrap items-center gap-1.5">
        <FilterChip
          active={status === null}
          onClick={() => change({ status: null })}
          label={t('papers.all')}
          count={counts.all}
        />
        {READING_STATUSES.map(s => (
          <FilterChip
            key={s}
            active={status === s}
            onClick={() => change({ status: s })}
            color={READING_COLOR[s]}
            label={t(`papers.status.${s}`)}
            count={statusCount.get(s) ?? 0}
          />
        ))}
        {notNow && (
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto text-muted-foreground"
            onClick={() => offerZotero(true)}
          >
            {t('zotero.connectLong')}
          </Button>
        )}
        <div
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-md border px-2',
            !notNow && 'ms-auto'
          )}
        >
          <SearchIcon className="size-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={e => change({ search: e.target.value })}
            placeholder={t('papers.search')}
            className="w-48 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
      </div>
      <ListDetail
        list={
          <>
            {papers.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {counts.all === 0 ? t('papers.empty') : t('library.noMatch')}
              </p>
            )}
            {papers.map(paper => (
              <PaperRow
                key={paper.id}
                paper={paper}
                selected={paper.id === selected}
                onSelect={() => change({ id: paper.id })}
              />
            ))}
          </>
        }
        detail={
          selected === null ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('papers.pickOne')}
            </p>
          ) : (
            <PaperDetail
              id={selected}
              onDeleted={() => {
                // Another paper may have been picked meanwhile.
                setChosen(now =>
                  now.id === selected ? { ...now, id: null } : now
                )
                if (useUIStore.getState().focusPaperId === selected)
                  leaveLinked()
              }}
            />
          )
        }
      />
    </div>
  )
}
