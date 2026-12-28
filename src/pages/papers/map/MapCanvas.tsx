/**
 * The picture of a map: papers as circles, larger when more papers of the
 * library cite them and coloured by year, with lines between those tied. A
 * canvas, driven by `stage.ts`; React only tells it what to show.
 *
 * It is hidden from screen readers. The lists beside it have the same papers
 * and everything one can do with them.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LibraryMap } from '@/lib/tauri-bindings'
import { MapControls } from './MapControls'
import { MapLegend } from './MapLegend'
import { createStage, type Stage } from './stage'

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
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage | null>(null)

  // What a click does may change with every render; the stage stays.
  const events = useRef({ onSelect, onPoint })
  useEffect(() => {
    events.current = { onSelect, onPoint }
  }, [onSelect, onPoint])
  useEffect(() => {
    if (!canvas.current || !tip.current) return
    const created = createStage(canvas.current, tip.current, {
      onSelect: id => events.current.onSelect(id),
      onPoint: id => events.current.onPoint(id),
    })
    setStage(created)
    return () => created?.stop()
  }, [])

  useEffect(() => {
    const element = canvas.current
    if (!element || !stage) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0)
        stage.resize({ width, height, covered, bottom })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [stage, covered, bottom])

  // Only another map is shown anew, not the same one opened another way.
  const fast = useRef(isFast)
  useEffect(() => {
    fast.current = isFast
  }, [isFast])
  useEffect(() => stage?.show(map, fast.current), [stage, map])
  useEffect(
    () => stage?.light(pointed ?? selected, selected),
    [stage, map, pointed, selected]
  )
  useEffect(() => stage?.wait(waiting), [stage, waiting])

  return (
    <div
      style={{ top }}
      className="absolute inset-x-0 bottom-0 flex flex-col select-none"
    >
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvas}
          aria-hidden="true"
          className="absolute inset-0 size-full touch-none"
        />
        <div
          ref={tip}
          aria-hidden="true"
          className="pointer-events-none absolute start-0 top-0 max-w-64 rounded-md bg-popover/95 px-2.5 py-1.5 text-center text-xs text-balance text-popover-foreground opacity-0 shadow-lg transition-opacity duration-100 data-[shown=true]:opacity-100 data-[shown=true]:delay-150 data-[shown=true]:duration-150"
        />
        <MapControls
          label={t('paperMap.zoom.label')}
          end={covered}
          onIn={() => stage?.zoom(1.5)}
          onOut={() => stage?.zoom(1 / 1.5)}
          onFit={() => stage?.showAll()}
        />
      </div>
      <MapLegend map={map} end={covered} />
    </div>
  )
}
