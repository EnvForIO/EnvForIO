/**
 * The map of one paper with its lists, which lie over it at the right. What
 * is pointed at or selected on one side shows on the other. It stays when
 * another map comes, so the picture can move from one to the next.
 */
import { useState } from 'react'
import { useScaled } from '@/hooks/use-scaled'
import type { LibraryMap } from '@/lib/tauri-bindings'
import { useMapStore } from './map-store'
import { MapCanvas } from './MapCanvas'
import { SidePane } from './SidePane'

const PANE = 320 // px, with 12 px around it
const TITLE = 76 // px at the default text size

export function MapView({
  map,
  isFast,
  waiting,
}: {
  map: LibraryMap
  isFast: boolean
  waiting: string | null
}) {
  // In the store, so it is selected again after a look elsewhere.
  const picked = useMapStore(state => state.picked)
  const selected = picked?.on === map.centre ? picked.id : null
  const setSelected = (id: string | null) =>
    useMapStore.setState({
      picked: id === null ? null : { on: map.centre, id },
    })
  const [pointed, setPointed] = useState<string | null>(null)
  const [shown, setShown] = useState(map.centre)
  if (shown !== map.centre) {
    setShown(map.centre)
    setPointed(null)
  }
  return (
    <div className="relative h-full">
      <MapCanvas
        map={map}
        isFast={isFast}
        covered={PANE + 12}
        top={useScaled(TITLE)}
        selected={selected}
        pointed={pointed}
        waiting={waiting}
        onSelect={setSelected}
        onPoint={setPointed}
      />
      <SidePane
        key={map.centre} // another map starts with its list, at the top
        map={map}
        width={PANE}
        selected={selected}
        pointed={pointed}
        onSelect={setSelected}
        onPoint={setPointed}
      />
    </div>
  )
}
