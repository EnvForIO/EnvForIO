/**
 * Ideas (Seedbank), a tab of Research: "jot down a new idea" on top, filter
 * chips, then the list on the left and the selected idea on the right.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCreateIdea, useIdeas } from '@/api/ideas'
import { AddRow } from '@/components/AddRow'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Resizer } from '@/components/layout/Resizer'
import { useWidth } from '@/hooks/use-width'
import { useUIStore } from '@/store/ui-store'
import type { IdeaFilter } from '@/lib/tauri-bindings'
import { IdeaCard } from './IdeaCard'
import { IdeaDetail } from './IdeaDetail'
import { IdeaFilterBar } from './IdeaFilterBar'
import { NO_FILTER } from './status'

export function IdeasPage() {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<IdeaFilter>(NO_FILTER)
  const [selected, setSelected] = useState<number | null>(
    () => useUIStore.getState().focusIdeaId
  )
  const width = useWidth('ideas')
  const [draft, setDraft] = useState('')
  const { data: ideas = [] } = useIdeas(filter)
  const createIdea = useCreateIdea()

  const add = () => {
    if (draft.trim() === '') return
    createIdea.mutate(draft, { onSuccess: idea => setSelected(idea.id) })
    setDraft('')
  }

  return (
    <div className="panes">
      <div className="pane pane-list flex min-w-0 flex-col" style={{ width }}>
        <div className="column-head flex flex-col gap-1">
          <AddRow
            value={draft}
            onChange={setDraft}
            onAdd={add}
            placeholder={t('ideas.jotDown')}
          />
          <IdeaFilterBar filter={filter} onChange={setFilter} />
        </div>
        <FitScrollArea className="min-h-0 flex-1">
          <div className="list-pad flex flex-col gap-0.5 pb-6">
            {ideas.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t('ideas.empty')}
              </p>
            )}
            {ideas.map(idea => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                selected={idea.id === selected}
                onSelect={() => setSelected(idea.id)}
              />
            ))}
          </div>
        </FitScrollArea>
      </div>
      <Resizer column="ideas" />
      <FitScrollArea className="pane min-w-0 flex-1">
        <div className="page-pad">
          <div className="page-measure pb-10">
            {selected === null ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t('ideas.pickOne')}
              </p>
            ) : (
              <IdeaDetail
                id={selected}
                onDeleted={() =>
                  // Another idea may have been picked meanwhile.
                  setSelected(now => (now === selected ? null : now))
                }
              />
            )}
          </div>
        </div>
      </FitScrollArea>
    </div>
  )
}
