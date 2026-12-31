/** Notes that have all the words, each with the line that matches best. */
import { useTranslation } from 'react-i18next'
import { useNoteSearch } from '@/api/notes'
import { Parts } from '@/components/Parts'
import { FitScrollArea } from '@/components/FitScrollArea'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { tip } from '@/lib/tip'
import { RESULTS_ID, walkResults } from './walk-results'

export function NoteSearchResults({
  search,
  isReading,
}: {
  search: string
  isReading: boolean
}) {
  const { t } = useTranslation()
  const { data: found } = useNoteSearch(search)
  const notePath = useUIStore(state => state.notePath)
  if (!found) return null
  const { hits, total } = found
  const count =
    total === 0
      ? t('notes.foundNone')
      : hits.length < total
        ? t('notes.foundMore', { shown: hits.length, count: total })
        : t('notes.found', { count: total })

  return (
    <FitScrollArea className="min-h-0 flex-1">
      <p role="status" className="px-4 pb-1.5 text-xs text-muted-foreground">
        {isReading ? t('notes.reading') : count}
      </p>
      <div
        id={RESULTS_ID}
        onKeyDown={walkResults}
        className="flex flex-col px-2 pb-6"
      >
        {hits.map(hit => (
          <button
            key={hit.path}
            type="button"
            {...tip(hit.path)}
            // Found again in the note itself.
            onClick={() =>
              useUIStore
                .getState()
                .showNote(hit.path, { find: { text: search } })
            }
            className={cn(
              'rounded-md px-2 py-1.5 text-start hover:bg-accent focus-visible:-outline-offset-2!',
              hit.path === notePath && 'bg-selected hover:bg-selected'
            )}
          >
            <span className="block truncate text-ui">
              <Parts parts={hit.name} hitClass="font-semibold" />
            </span>
            {hit.line.length > 0 && (
              <span className="line-clamp-2 text-xs break-words text-muted-foreground">
                <Parts
                  parts={hit.line}
                  hitClass="font-medium text-foreground"
                />
              </span>
            )}
          </button>
        ))}
      </div>
    </FitScrollArea>
  )
}
