/**
 * Ideas (Seedbank), a tab of Research: "jot down a new idea" on top, filter
 * chips, then the list on the left and the selected idea on the right.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCreateIdea, useIdeas } from '@/api/ideas'
import { AddRow } from '@/components/AddRow'
import { ListDetail } from '@/components/ListDetail'
import { useUIStore } from '@/store/ui-store'
import type { IdeaFilter } from '@/lib/tauri-bindings'
import { IdeaCard } from './IdeaCard'
import { IdeaDetail } from './IdeaDetail'
import { IdeaFilters } from './IdeaFilters'
import { NO_FILTER } from './status'

export function IdeasPage() {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<IdeaFilter>(NO_FILTER)
  const [selected, setSelected] = useState<number | null>(
    () => useUIStore.getState().focusIdeaId
  )
  const [draft, setDraft] = useState('')
  const { data: ideas = [] } = useIdeas(filter)
  const createIdea = useCreateIdea()

  const add = () => {
    if (draft.trim() === '') return
    createIdea.mutate(draft, { onSuccess: idea => setSelected(idea.id) })
    setDraft('')
  }

  return (
    <div className="flex h-full flex-col gap-3 px-8 pt-4">
      <AddRow
        value={draft}
        onChange={setDraft}
        onAdd={add}
        placeholder={t('ideas.jotDown')}
      />
      <IdeaFilters filter={filter} onChange={setFilter} />
      <ListDetail
        list={
          <>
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
          </>
        }
        detail={
          selected === null ? (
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
          )
        }
      />
    </div>
  )
}
