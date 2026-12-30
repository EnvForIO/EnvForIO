/** The title of the graph, how much there is, and which part of it shows. */
import { inRow } from '@/i18n/words'
import { useTranslation } from 'react-i18next'
import { Segmented } from '@/components/ui/segmented'
import { tip } from '@/lib/tip'
import { useUIStore } from '@/store/ui-store'
import { centreOn, idOfNote, useGraphStore } from './graph-store'
import { linksOf, type Thing } from './model'
import type { Graph } from './use-graph'

export function GraphHead({
  graph,
  isReading,
}: {
  graph: Graph | null
  isReading: boolean
}) {
  const { t } = useTranslation()
  const all = graph?.all
  const web = graph?.shown
  const centre = useGraphStore(state => state.centre)
  const steps = useGraphStore(state => state.steps)
  const picked = useGraphStore(state => state.picked)
  const notePath = useUIStore(state => state.notePath)
  const has = (id: string | null) => all?.things.some(thing => thing.id === id)
  const open = notePath === null ? null : idOfNote(notePath)
  // The one picked, else the note open on the Notes page, else the one with
  // the most links.
  const next =
    [picked, open].find(has) ??
    all?.things.reduce<Thing | null>(
      (most, one) => (most && linksOf(most) >= linksOf(one) ? most : one),
      null
    )?.id

  const name = all?.things.find(thing => thing.id === centre)?.name
  const notes = web?.things.filter(thing => thing.kind === 'note').length ?? 0
  const counts = isReading
    ? t('notes.reading')
    : web && web.things.length > 0
      ? centre === null && all?.ties.length === 0
        ? t('noteGraph.noLinks')
        : inRow(
            t('noteGraph.notes', { count: notes }),
            t('noteGraph.links', { count: web.ties.length })
          )
      : ''
  return (
    <header className="page-head mb-0! flex-wrap gap-y-1 px-(--page-pad) pt-(--page-top)">
      <div className="page-title flex-[1_1_16rem]">
        <h1 className="truncate type-page" {...tip(name)}>
          {name ?? t('noteGraph.title')}
        </h1>
        <p role="status" className="truncate text-xs text-muted-foreground">
          {counts}
        </p>
      </div>
      {all && all.things.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {centre !== null && (
            <Segmented
              label={t('noteGraph.steps')}
              value={`${steps}`}
              onChange={value =>
                useGraphStore.setState({ steps: value === '1' ? 1 : 2 })
              }
              options={[1, 2].map(count => ({
                value: `${count}`,
                label: t('noteGraph.step', { count }),
              }))}
            />
          )}
          {next && (
            <Segmented
              label={t('noteGraph.scope')}
              value={centre === null ? 'all' : 'around'}
              onChange={value => {
                if (value === 'around') centreOn(next)
                else useGraphStore.setState({ centre: null, picked: centre })
              }}
              options={[
                { value: 'all', label: t('noteGraph.all') },
                { value: 'around', label: t('noteGraph.around') },
              ]}
            />
          )}
        </div>
      )}
    </header>
  )
}
