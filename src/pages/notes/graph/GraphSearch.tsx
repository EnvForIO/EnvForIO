/** The search above the list, and how the list is sorted or what was found.
 *  Enter picks the first one found, Down goes on in the list. */
import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchIcon } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { XIcon } from '@/components/marks'
import { isEnter } from '@/lib/keys'
import { useGraphStore, type Sort } from './graph-store'
import { LIST_ID } from './GraphList'
import type { Row } from './rows'

const SORTS: Sort[] = ['links', 'name']

export function GraphSearch({
  ref,
  found,
  rows,
}: {
  ref: Ref<HTMLInputElement>
  found: number | null // null: no search
  rows: Row[]
}) {
  const { t } = useTranslation()
  const search = useGraphStore(state => state.search)
  const sort = useGraphStore(state => state.sort)
  // What is picked would dim what is found.
  const setSearch = (text: string) =>
    useGraphStore.setState({ search: text, picked: null })
  const picked = useGraphStore(state => state.picked)
  const ids = rows.flatMap(row => ('thing' in row ? row.thing.id : []))
  const at = ids.findIndex(id => id === picked)
  const pick = (index: number) => {
    const id = ids[Math.min(index, ids.length - 1)]
    if (id !== undefined) useGraphStore.setState({ picked: id })
  }
  return (
    <>
      <div className="field mx-3 shrink-0 gap-2">
        <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          ref={ref}
          value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') setSearch('')
            if (isEnter(e) && found !== null) pick(0)
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              pick(at + 1)
              document.getElementById(LIST_ID)?.focus()
            }
          }}
          placeholder={t('noteGraph.search')}
          aria-label={t('noteGraph.search')}
          className="min-w-0 flex-1 bg-transparent text-ui outline-none placeholder:text-muted-foreground"
        />
        {search !== '' && (
          <IconButton
            label={t('notes.clearSearch')}
            onClick={() => setSearch('')}
            className="rounded-sm text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </IconButton>
        )}
      </div>
      <div className="flex items-center gap-3 px-4 text-xs text-muted-foreground">
        {found !== null ? (
          <p role="status">{t('noteGraph.found', { count: found })}</p>
        ) : (
          <div
            role="group"
            aria-label={t('paperMap.sort.label')}
            className="flex items-center gap-3"
          >
            {t('paperMap.sort.label')}
            {SORTS.map(by => (
              <button
                key={by}
                type="button"
                aria-pressed={sort === by}
                onClick={() => useGraphStore.setState({ sort: by })}
                className="rounded-sm hover:text-foreground aria-pressed:font-medium aria-pressed:text-foreground"
              >
                {t(`noteGraph.sort.${by}`)}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
