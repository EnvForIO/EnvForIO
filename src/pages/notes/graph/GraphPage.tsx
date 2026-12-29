/**
 * The graph of the notes: each note a dot, each link a line, and the ideas,
 * papers, projects and runs that notes link to. All of it, or what is one or
 * two steps from one of them. At the left the same as a list.
 *
 * Nothing of it is kept: it is made anew from the notes each time.
 *
 * Keys on this page: Ctrl+Shift+F search, as on the Notes page.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  setNotesPageOpen,
  startNote,
  useNotesGraph,
  useNotesState,
} from '@/api/notes'
import { errorText } from '@/api/papers'
import { BarCrumbs } from '@/components/layout/BarCrumbs'
import { Resizer } from '@/components/layout/Resizer'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { useWidth } from '@/hooks/use-width'
import { useUIStore } from '@/store/ui-store'
import { NotesWelcome } from '../NotesWelcome'
import { useGraphStore, usePointed } from './graph-store'
import { GraphHead } from './GraphHead'
import { GraphKinds } from './GraphKinds'
import { GraphList } from './GraphList'
import { GraphPicture } from './GraphPicture'
import { GraphSearch } from './GraphSearch'
import { openThing } from './open-thing'
import { useArrivalFocus } from './use-arrival-focus'
import { useGraph } from './use-graph'

export function GraphPage() {
  const { data: state } = useNotesState()
  // Looks at the folder as often as on the Notes page.
  useEffect(() => {
    void setNotesPageOpen(true)
    return () => void setNotesPageOpen(false)
  }, [])
  if (state === undefined) return null
  if (state.folder === null) return <NotesWelcome recent={state.recent} />
  return <Workspace isReading={state.reading} problem={state.problem} />
}

function Workspace({
  isReading,
  problem,
}: {
  isReading: boolean
  problem: string | null
}) {
  const { t } = useTranslation()
  const width = useWidth('noteTree')
  const { data, error } = useNotesGraph()
  const { graph, isGone } = useGraph(data)
  const centre = useGraphStore(state => state.centre)
  const searchField = useRef<HTMLInputElement>(null)
  const page = useRef<HTMLDivElement>(null)
  useArrivalFocus(page, graph !== null, centre)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey) return
      if (e.key.toLowerCase() !== 'f') return
      e.preventDefault()
      searchField.current?.focus()
      searchField.current?.select()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      usePointed.setState({ id: null })
    }
  }, [])

  const isEmpty = graph?.all.things.length === 0
  return (
    <div ref={page} className="panes">
      <BarCrumbs
        above={t('notes.title')}
        here={t('noteGraph.title')}
        onUp={() => useUIStore.getState().openPage('notes')}
      />
      <div className="pane flex shrink-0 flex-col gap-2 pt-2" style={{ width }}>
        <GraphSearch
          ref={searchField}
          found={graph?.found ?? null}
          rows={graph?.rows ?? []}
        />
        {graph && (
          <GraphList
            rows={graph.rows}
            onOpen={thing => thing.kind !== 'missing' && openThing(thing)}
          />
        )}
      </div>
      <Resizer column="noteTree" />
      <div className="pane flex min-w-0 flex-1 flex-col select-none">
        {problem !== null && (
          <Banner status="error" className="m-2 mb-0">
            {t('notes.cannotRead')}: {problem}. {t('notes.cannotReadHint')}
          </Banner>
        )}
        <GraphHead graph={graph} isReading={isReading} />
        <div className="relative flex min-h-0 flex-1 flex-col">
          {graph && (
            <GraphPicture
              drawn={graph.drawn}
              things={graph.shown.things}
              centre={centre}
            />
          )}
        </div>
        {graph && !isEmpty && (
          <GraphKinds web={graph.offered} isAll={centre === null} />
        )}
        {isEmpty && !isReading && (
          <EmptyState
            title={t('noteGraph.empty')}
            description={t('noteGraph.emptyHint')}
          >
            <Button size="sm" onClick={() => void startNote('')}>
              {t('notes.new')}
            </Button>
          </EmptyState>
        )}
        {error && !graph && !isGone && (
          <EmptyState
            title={t('noteGraph.failed')}
            description={errorText(error)}
          />
        )}
        {isGone && (
          <EmptyState
            title={t('noteGraph.gone')}
            description={t('noteGraph.goneHint')}
          >
            <Button
              size="sm"
              variant="outline"
              onClick={() => useGraphStore.setState({ centre: null })}
            >
              {t('noteGraph.showAll')}
            </Button>
          </EmptyState>
        )}
        {graph && !isEmpty && graph.shown.things.length === 0 && (
          <EmptyState
            title={t('noteGraph.hidden')}
            description={t('noteGraph.hiddenHint')}
          />
        )}
      </div>
    </div>
  )
}
