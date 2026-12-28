/**
 * The picture: papers as circles, larger when cited more and darker when
 * newer, with lines between the most alike. Drawn as SVG by ourselves:
 * ECharts lays graphs out at random and cannot keep labels apart.
 *
 * The picture is hidden from screen readers. The lists beside it have the
 * same papers and everything one can do with them.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PaperMap } from '@/lib/tauri-bindings'
import { labelBelow, placeLabels } from './labels'
import { layoutMap, type Placed } from './layout'
import { MapControls } from './MapControls'
import { MapLegend } from './MapLegend'
import { MapNode } from './MapNode'
import { MapTip } from './MapTip'
import {
  labelOf,
  labelOrder,
  labelWidth,
  neighbours,
  ownershipOf,
  shadeOf,
  yearsOf,
} from './model'
import { fit, wheel, zoomAt, type Size, type View } from './viewport'

const CLICK = 4 // px a pointer may move and still click

export function MapCanvas({
  map,
  selected,
  pointed,
  onSelect,
  onPoint,
}: {
  map: PaperMap
  selected: string | null
  pointed: string | null
  onSelect: (id: string | null) => void
  onPoint: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [moved, setMoved] = useState<View | null>(null) // null: all in view

  const { content, owned } = map
  const [placed] = useState(() => layoutMap(content))
  // Only for the pointer on the map: the list has its titles.
  const [over, setOver] = useState<string | null>(null)
  const view = moved ?? (size && fit(placed, size))

  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize(entry.contentRect)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Not onWheel: React's listener cannot keep the page from scrolling.
  useEffect(() => {
    const element = box.current
    if (!element || !size) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { left, top } = element.getBoundingClientRect()
      setMoved(now =>
        wheel(now ?? fit(placed, size), e, e.clientX - left, e.clientY - top)
      )
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [size, placed])

  const papers = [content.centre, ...content.near.map(n => n.paper)]
  const overPaper = papers.find(p => p.workId === over)
  const overPlace = placed.find(p => p.id === over)
  // Not for the selected one: it is open beside the map.
  const tip = view && size && overPaper && overPlace && over !== selected && (
    <MapTip
      title={overPaper.title}
      at={{
        id: overPlace.id,
        x: overPlace.x * view.k + view.x,
        y: overPlace.y * view.k + view.y,
        r: overPlace.r * Math.sqrt(view.k),
      }}
      size={size}
    />
  )

  const zoom = (factor: number) =>
    view &&
    size &&
    setMoved(zoomAt(view, factor, size.width / 2, size.height / 2))

  return (
    <div
      ref={box}
      className="relative min-w-0 flex-1 touch-none overflow-hidden select-none"
    >
      {view && (
        <svg
          aria-hidden="true"
          className="size-full animate-in cursor-grab duration-300 fade-in active:cursor-grabbing motion-reduce:animate-none"
          onPointerDown={e => {
            if (e.button !== 0) return
            drag.current = { x: e.clientX, y: e.clientY, moved: false }
          }}
          onPointerMove={e => {
            const from = drag.current
            if (!from) return
            const dx = e.clientX - from.x
            const dy = e.clientY - from.y
            if (!from.moved && Math.hypot(dx, dy) < CLICK) return
            // Only now: a captured pointer would take the click from a paper.
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, moved: true }
            setMoved({ ...view, x: view.x + dx, y: view.y + dy })
          }}
          onPointerUp={e => {
            // On a paper: select it. Beside them: select nothing.
            const paper = (e.target as Element).closest('[data-paper]')
            if (drag.current && !drag.current.moved)
              onSelect(paper?.getAttribute('data-paper') ?? null)
            drag.current = null
          }}
          onPointerCancel={() => (drag.current = null)}
        >
          <g transform={`translate(${view.x} ${view.y})`}>
            <Papers
              map={map}
              placed={placed}
              k={view.k}
              lit={pointed ?? selected}
              selected={selected}
              onPoint={id => {
                setOver(id)
                onPoint(id)
              }}
            />
          </g>
        </svg>
      )}
      {tip}
      <MapLegend years={yearsOf(content)} hasOwned={owned.length > 0} />
      <MapControls
        label={t('paperMap.zoom.label')}
        onIn={() => zoom(1.4)}
        onOut={() => zoom(1 / 1.4)}
        onFit={() => setMoved(null)}
      />
    </div>
  )
}

/** Everything that moves together: only a change of zoom draws it anew. */
function Papers({
  map: { content, owned },
  placed,
  k,
  lit,
  selected,
  onPoint,
}: {
  map: PaperMap
  placed: Placed[]
  k: number
  lit: string | null
  selected: string | null
  onPoint: (id: string | null) => void
}) {
  const papers = new Map(
    [content.centre, ...content.near.map(n => n.paper)].map(p => [p.workId, p])
  )
  const years = yearsOf(content)
  // Circles grow slower than the distances, so zooming in makes room.
  const circles = placed.map(p => ({
    id: p.id,
    x: p.x * k,
    y: p.y * k,
    r: p.r * Math.sqrt(k),
  }))
  const at = new Map(circles.map(c => [c.id, c]))
  const text = (id: string) => {
    const paper = papers.get(id)
    return paper ? labelOf(paper) : ''
  }
  const order = labelOrder(content, owned)
  const labels = placeLabels(
    order.ids.map(id => at.get(id)).filter(c => c !== undefined),
    id => labelWidth(text(id)),
    order.always
  )
  const pointedAt = lit === null ? undefined : at.get(lit)
  if (pointedAt && !labels.some(l => l.id === lit))
    labels.push(labelBelow(pointedAt))

  // A paper from the lists that is not on the map lights nothing.
  const near = pointedAt ? neighbours(content.links, pointedAt.id) : null
  const dim = (id: string) => near !== null && !near.has(id)
  const fade = 'transition-opacity duration-150 motion-reduce:transition-none'

  return (
    <>
      {content.links.map(({ a, b, weight }) => {
        const from = at.get(a)
        const to = at.get(b)
        if (!from || !to) return null
        const isLit = near !== null && (a === lit || b === lit)
        return (
          <line
            key={`${a}-${b}`}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke={isLit ? 'var(--primary)' : 'var(--foreground)'}
            strokeWidth={isLit ? 1.5 : 1}
            opacity={isLit ? 0.75 : near ? 0.04 : 0.09 + 0.25 * weight}
            className={fade}
          />
        )
      })}
      {circles.map(circle => (
        <MapNode
          key={circle.id}
          circle={circle}
          color={shadeOf(papers.get(circle.id)?.year ?? null, years)}
          ownership={ownershipOf(owned, circle.id)}
          isCentre={circle.id === content.centre.workId}
          isSelected={circle.id === selected}
          isDim={dim(circle.id)}
          onPoint={onPoint}
        />
      ))}
      {labels.map(({ id, x, y }) => (
        <text
          key={id}
          x={x}
          y={y}
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={id === content.centre.workId || id === lit ? 600 : 400}
          fill="var(--foreground)"
          stroke="var(--background)"
          strokeWidth={3}
          strokeLinejoin="round"
          paintOrder="stroke"
          opacity={dim(id) ? 0.12 : 0.9}
          className={`pointer-events-none ${fade}`}
        >
          {text(id)}
        </text>
      ))}
    </>
  )
}
