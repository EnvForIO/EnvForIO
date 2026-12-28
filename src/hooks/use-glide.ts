/**
 * Rows glide to their new place when a list changes, so that the eye keeps
 * the one it was on. Put it on the element around the rows; each row, and
 * each heading that follows a list, carries `data-glide` with its id.
 *
 * It is only drawn: the focus, the scroll position and what a click hits are
 * right from the first frame. Rows can be nested (a task's subtasks): each is
 * measured from the row around it, which takes it along.
 *
 * It looks at the page, not at React: whatever part of the list changed, the
 * observer is called after that commit and before the browser paints.
 */
import { useLayoutEffect, useRef } from 'react'

const TIMING = { duration: 180, easing: 'ease-out' } // ms
const MOST = 40 // rows in sight that move at once; more is another list
const SETTLED = 400 // ms: what a page shows first arrives in pieces

interface Place {
  top: number // px, from `parent`
  parent: string // the row around it, '' for the list itself
}

const idOf = (row: HTMLElement) => row.dataset['glide'] ?? ''
const rowAround = (row: HTMLElement) =>
  row.parentElement?.closest<HTMLElement>('[data-glide]')

function glide(list: HTMLElement): () => void {
  let places = new Map<string, Place>()
  let width = list.clientWidth
  const quietUntil = performance.now() + SETTLED
  // How far a row that is still on its way is from its place.
  const running = new WeakMap<Element, { by: number; animation: Animation }>()
  let dragged: string | null = null
  let isDragging = false

  const offsetOf = (row: Element) => {
    const { by = 0, animation } = running.get(row) ?? {}
    const progress = animation?.effect?.getComputedTiming().progress
    return typeof progress === 'number' ? by * (1 - progress) : 0
  }

  /** Where every row is now, without what is still being drawn. */
  const measure = () => {
    const rows = [...list.querySelectorAll<HTMLElement>('[data-glide]')]
    return rows.map(row => {
      const parent = rowAround(row)
      const isInList = parent && list.contains(parent)
      const from = (isInList ? parent : list).getBoundingClientRect().top
      const { top, bottom } = row.getBoundingClientRect()
      const offset = offsetOf(row)
      const place = {
        top: top - offset - from,
        parent: isInList ? idOf(parent) : '',
      }
      return { row, id: idOf(row), place, offset, top, bottom }
    })
  }
  const remember = (now: ReturnType<typeof measure>) => {
    places = new Map(now.map(({ id, place }) => [id, place]))
    width = list.clientWidth
  }

  const draw = () => {
    const before = places
    const now = measure()
    const isOther =
      before.size === 0 ||
      width !== list.clientWidth || // the details opened beside it
      isDragging ||
      performance.now() < quietUntil ||
      document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    remember(now)
    if (isOther) return

    const seen = list
      .closest('[data-slot="scroll-area-viewport"]')
      ?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight }
    const moves = now.flatMap(({ row, id, place, offset, top, bottom }) => {
      const old = before.get(id)
      const isNew = old?.parent !== place.parent
      // In a new row it comes with that one.
      if (isNew && place.parent !== '' && !before.has(place.parent)) return []
      const by = isNew || !old ? 0 : old.top + offset - place.top
      if (!isNew && (Math.abs(by) < 1 || id === dragged)) return []
      if (!isNew && old.top === place.top) return [] // still on its way
      const isSeen = [top, top + by].some(
        at => at < seen.bottom && at + bottom - top > seen.top
      )
      return isSeen ? [{ row, by, isNew }] : []
    })
    if (moves.length > MOST) return
    for (const { row, by, isNew } of moves) {
      running.get(row)?.animation.cancel()
      const animation = row.animate(
        isNew
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
        TIMING
      )
      running.set(row, { by, animation })
    }
  }

  remember(measure())
  const changed = new MutationObserver(draw)
  changed.observe(list, { childList: true, subtree: true })
  const sized = new ResizeObserver(() => remember(measure()))
  sized.observe(list)

  const stop = new AbortController()
  const early = { signal: stop.signal, capture: true, passive: true }
  let forget: ReturnType<typeof setTimeout> | undefined
  const onStart = (e: Event) => {
    clearTimeout(forget)
    isDragging = true
    dragged =
      (e.target as Element).closest<HTMLElement>('[data-glide]')?.dataset[
        'glide'
      ] ?? null
  }
  // The others settle after the drop; the dropped one is there already.
  const onEnd = () => {
    isDragging = false
    clearTimeout(forget)
    forget = setTimeout(() => (dragged = null), SETTLED)
  }
  list.addEventListener('dragstart', onStart, early)
  list.addEventListener('drop', onEnd, early)
  list.addEventListener('dragend', onEnd, early)
  return () => {
    clearTimeout(forget)
    stop.abort()
    changed.disconnect()
    sized.disconnect()
  }
}

/** `resetKey`: what is listed (view, filter, project). When it changes, the
 *  rows are others, and nothing moves. */
export function useGlide<List extends HTMLElement>(resetKey: unknown) {
  const list = useRef<List>(null)
  // As a string: a filter is another object each time.
  const key = JSON.stringify(resetKey)
  useLayoutEffect(() => {
    if (list.current) return glide(list.current)
  }, [key])
  return list
}
