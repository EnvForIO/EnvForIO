/**
 * The picture of a map on a canvas, driven by `stage.ts`, with its zoom
 * buttons; React only tells it what to show.
 *
 * It is hidden from screen readers. Whoever uses it has a list beside it with
 * the same things and everything one can do with them.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReadColours } from './colours'
import { MapControls } from './MapControls'
import type { Picture } from './picture'
import { createStage, type Stage } from './stage'

export function MapStage({
  picture,
  colours,
  isFast,
  covered = 0,
  bottom = 0,
  least,
  map = null,
  reveals = null,
  selected,
  pointed,
  waiting = null,
  onSelect,
  onPoint,
}: {
  picture: Picture
  colours: ReadColours // of its dots; always the same function
  isFast: boolean // it was here already: no need to make a show of it
  covered?: number // px at the right that lie under a list
  bottom?: number // px of the map that lie under something
  least?: number // zoom
  /** The same as before: the picture changed, but the view stays. */
  map?: string | null
  /** Keeps the selected dot in sight, above so many px at the bottom. */
  reveals?: number | null
  selected: string | null
  pointed: string | null
  waiting?: string | null // the dot whose map is being made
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
    const created = createStage(
      canvas.current,
      tip.current,
      {
        onSelect: id => events.current.onSelect(id),
        onPoint: id => events.current.onPoint(id),
      },
      colours,
      least
    )
    setStage(created)
    return () => created?.stop()
  }, [colours, least])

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
  const shown = useRef<string | null>(null)
  useEffect(() => {
    stage?.show(picture, fast.current, map !== null && map === shown.current)
    shown.current = map
  }, [stage, picture, map])
  useEffect(
    () => stage?.light(pointed ?? selected, selected),
    [stage, picture, pointed, selected]
  )
  useEffect(() => stage?.wait(waiting), [stage, waiting])
  useEffect(() => {
    if (selected !== null && reveals !== null) stage?.reveal(selected, reveals)
  }, [stage, selected, reveals])

  return (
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
  )
}
