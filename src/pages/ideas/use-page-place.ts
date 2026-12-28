/**
 * Where an idea's page is scrolled to: the part a link asked for (once), else
 * where the idea was left, else its top. The text of the notes arrives after
 * the rest and makes the page longer, so the place is kept until the page has
 * settled or the user scrolls.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useUIStore, type IdeaSection } from '@/store/ui-store'
import { partId } from './parts'

const SETTLED = 1000 // ms
const places = new Map<number, number>() // px, by idea

/** Holds the page at `goal` for a moment; returns what lets go of it. */
function hold(view: HTMLElement, goal: () => number): () => void {
  const stop = new AbortController()
  const go = () => (view.scrollTop = goal())
  const sized = new ResizeObserver(go)
  const letGo = () => {
    sized.disconnect()
    stop.abort()
    clearTimeout(timer)
  }
  const timer = setTimeout(letGo, SETTLED)
  for (const type of ['wheel', 'pointerdown', 'keydown'])
    view.addEventListener(type, letGo, { signal: stop.signal, passive: true })
  go()
  if (view.firstElementChild) sized.observe(view.firstElementChild)
  return letGo
}

/** Put the ref on the page. `onAsked` shows what is not on the page yet. */
export function usePagePlace(
  ideaId: number,
  onAsked: (section: IdeaSection) => void
) {
  const page = useRef<HTMLDivElement>(null)
  const letGo = useRef<() => void>(undefined)
  const asked = useUIStore(state => state.ideaSection)
  const viewOf = () =>
    page.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')

  useLayoutEffect(() => {
    const view = viewOf()
    if (!view) return
    const left = places.get(ideaId) ?? 0
    letGo.current = hold(view, () => left)
    return () => {
      letGo.current?.()
      places.set(ideaId, view.scrollTop)
    }
  }, [ideaId])

  useEffect(() => {
    if (!asked) return
    useUIStore.getState().setIdeas({ ideaSection: null })
    onAsked(asked)
    const view = viewOf()
    if (!view) return
    letGo.current?.()
    letGo.current = hold(view, () => {
      const part =
        asked === 'progress' ? null : document.getElementById(partId(asked))
      if (!part) return 0
      const above = 16 // px, so that it does not stick to the edge
      const from = view.getBoundingClientRect().top + above
      return view.scrollTop + part.getBoundingClientRect().top - from
    })
  }, [asked, onAsked])

  return page
}
