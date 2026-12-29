/** The picture of the graph, with what is picked in it in short. */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapStage } from '@/components/map/MapStage'
import type { Picture } from '@/components/map/picture'
import { useGraphStore, usePointed } from './graph-store'
import { GraphCard } from './GraphCard'
import { graphColours } from './kind-colours'
import type { Thing } from './model'
import { openThing } from './open-thing'

const CARD = 180 // px of the picture that lie under the card
const LEAST = 0.06 // zoom: thousands of dots are to fit

const SLOW = 300 // ms, more than all but the largest graphs take

function Arranging() {
  const { t } = useTranslation()
  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW)
    return () => clearTimeout(timer)
  }, [])
  return (
    isSlow && (
      <p role="status" className="m-auto text-ui text-muted-foreground">
        {t('noteGraph.arranging')}
      </p>
    )
  )
}

export function GraphPicture({
  drawn,
  things,
  centre,
}: {
  drawn: { picture: Picture; centre: string | null } | null
  things: Thing[]
  centre: string | null
}) {
  const picked = useGraphStore(state => state.picked)
  const pointed = usePointed(state => state.id)
  const pick = (id: string | null) => useGraphStore.setState({ picked: id })
  const point = (id: string | null) => usePointed.setState({ id })
  const thing = things.find(one => one.id === picked)
  return (
    <>
      {!drawn && <Arranging />}
      {drawn && drawn.picture.dots.length > 0 && (
        <MapStage
          picture={drawn.picture}
          colours={graphColours}
          isFast
          least={LEAST}
          map={drawn.centre ?? 'all'}
          selected={thing?.id ?? null}
          pointed={pointed}
          reveals={CARD}
          onSelect={pick}
          onPoint={point}
        />
      )}
      {thing && (
        <GraphCard
          key={thing.id}
          thing={thing}
          isCentre={thing.id === centre}
          onOpen={() => openThing(thing)}
          onClose={() => pick(null)}
        />
      )}
    </>
  )
}
