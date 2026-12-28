/**
 * A map with its lists. What is pointed at or selected on one side shows on
 * the other.
 */
import { useState } from 'react'
import type { PaperMap } from '@/lib/tauri-bindings'
import { MapCanvas } from './MapCanvas'
import { SidePane } from './SidePane'

export function MapView({ map }: { map: PaperMap }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  return (
    <div className="flex h-full">
      <MapCanvas
        map={map}
        selected={selected}
        pointed={pointed}
        onSelect={setSelected}
        onPoint={setPointed}
      />
      <SidePane
        map={map}
        selected={selected}
        pointed={pointed}
        onSelect={setSelected}
        onPoint={setPointed}
      />
    </div>
  )
}
