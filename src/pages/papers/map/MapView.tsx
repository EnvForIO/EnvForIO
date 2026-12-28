/**
 * A map with its lists, which lie over it at the right. What is pointed at
 * or selected on one side shows on the other. It stays when another map
 * comes, so the picture can move from one to the next.
 */
import { useState } from 'react'
import type { PaperMap } from '@/lib/tauri-bindings'
import { MapCanvas } from './MapCanvas'
import { SidePane } from './SidePane'

const PANE = 320 // px, with 12 px around it

export function MapView({
  map,
  isFast,
  waiting,
}: {
  map: PaperMap
  isFast: boolean
  waiting: string | null
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const [shown, setShown] = useState(map)
  if (shown !== map) {
    setShown(map)
    setSelected(null)
    setPointed(null)
  }
  return (
    <div className="relative h-full">
      <MapCanvas
        map={map}
        isFast={isFast}
        covered={PANE + 12}
        selected={selected}
        pointed={pointed}
        waiting={waiting}
        onSelect={setSelected}
        onPoint={setPointed}
      />
      <SidePane
        // Another map starts with its list, at the top.
        key={`${map.content.centre.workId} ${map.readAt}`}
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
