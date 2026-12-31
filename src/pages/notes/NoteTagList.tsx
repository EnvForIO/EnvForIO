/** All tags in use, while the search is only a `#`: the most used first. */
import { useTranslation } from 'react-i18next'
import { useNoteTags } from '@/api/note-tags'
import { FitScrollArea } from '@/components/FitScrollArea'
import { RESULTS_ID, walkResults } from './walk-results'

export function NoteTagList({ onPick }: { onPick: (name: string) => void }) {
  const { t } = useTranslation()
  const { data: tags } = useNoteTags()
  if (!tags) return null
  return (
    <FitScrollArea className="min-h-0 flex-1">
      <p role="status" className="px-4 pb-1.5 text-xs text-muted-foreground">
        {tags.length === 0
          ? t('noteTags.none')
          : t('noteTags.all', { count: tags.length })}
      </p>
      <div
        id={RESULTS_ID}
        onKeyDown={walkResults}
        className="flex flex-col px-2 pb-6"
      >
        {tags.map(({ name, count }) => (
          <button
            key={name}
            type="button"
            onClick={() => onPick(name)}
            className="flex items-baseline gap-3 rounded-md px-2 py-1.5 text-start text-ui hover:bg-accent focus-visible:-outline-offset-2!"
          >
            <span className="min-w-0 flex-1 truncate">#{name}</span>
            {' ' /* or it is read out as one word */}
            <span className="text-xs text-muted-foreground tabular-nums">
              {count}
            </span>
          </button>
        ))}
      </div>
    </FitScrollArea>
  )
}
