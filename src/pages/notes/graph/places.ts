/** The places of the dots, worked out once for each graph. */
import { useEffect, useState } from 'react'
import type { Placed } from '@/components/map/picture'
import { arrange, type ToArrange } from './arrange'
import { linksOf, stepsFrom, type Web } from './model'

/** A part of the graph to draw. A new one is another object. */
export interface Part {
  web: Web
  centre: string | null // the first of its things
}
export type Places = Map<string, Placed>

const FEW = 250 // dots: so many take a few frames at most

function toArrange({ web, centre }: Part): ToArrange {
  const steps = centre === null ? null : stepsFrom(web, centre, 2)
  return {
    dots: web.things.map(thing => ({
      id: thing.id,
      links: linksOf(thing),
      step: steps?.get(thing.id) ?? 0,
    })),
    lines: web.ties.map(({ from, to }) => ({ a: from, b: to })),
    hasCentre: centre !== null,
  }
}

/** Returns how to stop. */
function find(part: Part, done: (places: Placed[]) => void): () => void {
  const graph = toArrange(part)
  if (graph.dots.length <= FEW || typeof Worker === 'undefined') {
    done(arrange(graph))
    return () => undefined
  }
  const worker = new Worker(new URL('./arrange.worker.ts', import.meta.url), {
    type: 'module',
  })
  worker.onmessage = (e: MessageEvent<Placed[]>) => {
    worker.terminate()
    done(e.data)
  }
  // Slower for the window, but there.
  worker.onerror = () => {
    worker.terminate()
    done(arrange(graph))
  }
  worker.postMessage(graph)
  return () => worker.terminate()
}

const known = new WeakMap<Web, { centre: string | null; places: Places }>()

export interface Arranged {
  part: Part
  places: Places
}

/** `part` with its places, or the one before while they are worked out. */
export function useArranged(part: Part | null): Arranged | null {
  const [arranged, setArranged] = useState<Arranged | null>(null)
  useEffect(() => {
    if (!part) return
    const before = known.get(part.web)
    let isWanted = true
    const show = (places: Places) => {
      if (isWanted) setArranged({ part, places })
    }
    if (before?.centre === part.centre) {
      // Not in the effect itself, which would draw the page twice.
      void Promise.resolve(before.places).then(show)
      return () => {
        isWanted = false
      }
    }
    const stop = find(part, found => {
      const places = new Map(found.map(place => [place.id, place]))
      known.set(part.web, { centre: part.centre, places })
      void Promise.resolve(places).then(show)
    })
    return () => {
      isWanted = false
      stop()
    }
  }, [part])
  return arranged
}
