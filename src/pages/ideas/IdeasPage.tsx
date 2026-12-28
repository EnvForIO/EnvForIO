/**
 * Ideas (Seedbank), a tab of Research: "jot down a new idea" on top, filter
 * chips, then the list on the left and the selected idea on the right.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useConferences } from '@/api/conferences'
import { useCreateIdea, useIdeas } from '@/api/ideas'
import { useToday } from '@/api/tasks'
import { AddRow } from '@/components/AddRow'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Resizer } from '@/components/layout/Resizer'
import { useWidth } from '@/hooks/use-width'
import { useNow } from '@/hooks/useNow'
import { neighbour } from '@/lib/neighbour'
import { useUIStore } from '@/store/ui-store'
import { IdeaCard } from './IdeaCard'
import { IdeaDetail } from './IdeaDetail'
import { IdeaFilterBar } from './IdeaFilterBar'
import { searchIdeas } from './search'
import { NO_FILTER } from './status'
import { EmptyState } from '@/components/ui/empty'

export function IdeasPage() {
  const { t } = useTranslation()
  // In the store, so all of it is as it was after looking elsewhere.
  const filter = useUIStore(state => state.ideaFilter)
  const selected = useUIStore(state => state.focusIdeaId)
  const draft = useUIStore(state => state.ideaDraft)
  const setIdeas = useUIStore(state => state.setIdeas)
  const width = useWidth('ideas')
  const [words, setWords] = useState('')
  const { data: all = [] } = useIdeas(filter)
  const ideas = searchIdeas(all, words)
  const createIdea = useCreateIdea()
  const today = useToday()
  const now = useNow()
  const { data: known } = useConferences()
  const around = today && {
    today,
    now,
    conferences: known?.conferences ?? [],
  }

  const pick = (id: number) => {
    setIdeas({ focusIdeaId: id })
    // The details of a todo do not stay beside another idea.
    const { selectedTaskId, selectTask } = useUIStore.getState()
    if (selectedTaskId !== null) selectTask(null)
  }

  const add = () => {
    if (draft.trim() === '') return
    createIdea.mutate(draft, {
      onSuccess: idea => setIdeas({ focusIdeaId: idea.id }),
    })
    setIdeas({ ideaDraft: '' })
  }

  return (
    <div className="panes">
      <div className="pane pane-list flex min-w-0 flex-col" style={{ width }}>
        <div className="column-head flex flex-col gap-1">
          <AddRow
            value={draft}
            onChange={text => setIdeas({ ideaDraft: text })}
            onAdd={add}
            placeholder={t('ideas.jotDown')}
          />
          <IdeaFilterBar
            filter={filter}
            onChange={next => setIdeas({ ideaFilter: next })}
            words={words}
            onWords={setWords}
          />
        </div>
        <FitScrollArea className="min-h-0 flex-1">
          <div id="idea-list" className="list-pad flex flex-col gap-0.5 pb-6">
            {ideas.length === 0 && (
              <EmptyState
                compact
                title={t(
                  words.trim() === '' && filter === NO_FILTER
                    ? 'ideas.empty'
                    : 'ideas.noMatch'
                )}
              />
            )}
            {around &&
              ideas.map(idea => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  around={around}
                  selected={idea.id === selected}
                  onSelect={() => pick(idea.id)}
                />
              ))}
          </div>
        </FitScrollArea>
      </div>
      <Resizer column="ideas" />
      {/* Each idea scrolls for itself, see `usePagePlace`. */}
      <FitScrollArea key={selected} className="pane min-w-0 flex-1">
        {/* Wider than other items: two columns of 65 and 25 characters. */}
        <div className="page-pad [--measure:58rem]">
          <div className="page-measure pb-10">
            {selected === null ? (
              <EmptyState
                title={t('ideas.pickOne')}
                description={t('ideas.pickHint')}
              />
            ) : (
              <IdeaDetail
                id={selected}
                onDeleted={() => {
                  const next = neighbour(
                    ideas.map(idea => idea.id),
                    selected
                  )
                  // Another idea may have been picked meanwhile.
                  if (useUIStore.getState().focusIdeaId === selected)
                    setIdeas({ focusIdeaId: next })
                }}
              />
            )}
          </div>
        </div>
      </FitScrollArea>
    </div>
  )
}
