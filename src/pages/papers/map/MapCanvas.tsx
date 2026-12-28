/**
 * The picture of a map: papers as circles, larger when cited more and
 * coloured by year, with lines between the most alike. A canvas, driven by
 * `stage.ts`; React only tells it what to show.
 *
 * It is hidden from screen readers. The lists beside it have the same papers
 * and everything one can do with them.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PaperMap } from '@/lib/tauri-bindings'
import { MapControls } from './MapControls'
import { MapLegend } from './MapLegend'
import { yearsOf } from './model'
import { createStage, type Stage } from './stage'

export function MapCanvas({
  map,
  isFast,
  covered,
  selected,
  pointed,
  waiting,
  onSelect,
  onPoint,
}: {
  map: PaperMap
  isFast: boolean // it was here already: no need to make a show of it
  covered: number // px at the right that lie under the list
  selected: string | null
  pointed: string | null
  waiting: string | null // the paper whose map is being read
  onSelect: (id: string | null) => void
  onPoint: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage | null>(null)

  useEffect(() => {
    if (!canvas.current || !tip.current) return
    const created = createStage(canvas.current, tip.current, {
      onSelect,
      onPoint,
    })
    setStage(created)
    return () => created?.stop()
  }, [onSelect, onPoint])

  useEffect(() => {
    const element = canvas.current
    if (!element || !stage) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) stage.resize({ width, height, covered })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [stage, covered])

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
    <div className="absolute inset-0 overflow-hidden select-none">
      <canvas
        ref={canvas}
        aria-hidden="true"
        className="absolute inset-0 size-full touch-none"
      />
      <div
        ref={tip}
        aria-hidden="true"
        className="pointer-events-none absolute start-0 top-0 max-w-64 rounded-md border border-border/60 bg-popover/95 px-2.5 py-1.5 text-center text-xs text-balance text-popover-foreground opacity-0 shadow-lg transition-opacity duration-100 data-[shown=true]:opacity-100 data-[shown=true]:delay-150 data-[shown=true]:duration-150"
      />
      <MapLegend years={yearsOf(map.content)} hasOwned={map.owned.length > 0} />
      <MapControls
        label={t('paperMap.zoom.label')}
        end={covered}
        onIn={() => stage?.zoom(1.5)}
        onOut={() => stage?.zoom(1 / 1.5)}
        onFit={() => stage?.showAll()}
      />
    </div>
  )
}
