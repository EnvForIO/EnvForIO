/**
 * The picture of a map of papers: circles, larger when more papers of the
 * library cite them and coloured by year, with lines between those tied, and
 * below it what that means. The lists beside it have the same papers.
 */
import { MapStage } from '@/components/map/MapStage'
import type { LibraryMap } from '@/lib/tauri-bindings'
import { MapLegend } from './MapLegend'
import { pictureOf } from './picture'
import { paperColours } from './shade'

export function MapCanvas({
  map,
  isFast,
  covered = 0,
  top,
  bottom = 0,
  selected,
  pointed,
  waiting = null,
  onSelect,
  onPoint,
}: {
  map: LibraryMap
  isFast: boolean // it was here already: no need to make a show of it
  covered?: number // px at the right that lie under the list
  top: number // px above the map, for a title: no name can get there
  bottom?: number // px of the map that lie under something
  selected: string | null
  pointed: string | null
  waiting?: string | null // the paper whose map is being made
  onSelect: (id: string | null) => void
  onPoint: (id: string | null) => void
}) {
  const picture = pictureOf(map)
  return (
    <div
      style={{ top }}
      className="absolute inset-x-0 bottom-0 flex flex-col select-none"
    >
      <MapStage
        picture={picture}
        colours={paperColours}
        isFast={isFast}
        covered={covered}
        bottom={bottom}
        selected={selected}
        pointed={pointed}
        waiting={waiting}
        onSelect={onSelect}
        onPoint={onPoint}
      />
      <MapLegend map={map} end={covered} />
    </div>
  )
}
