/** The scene (`scene.ts`) as the row, the room and the texts come in. */
import { useEffect, useReducer } from 'react'
import { useScaled } from '@/hooks/use-scaled'
import type { NoteRow } from '@/store/note-row'
import { keyOf } from './keys'
import { nextScene, settled, type Scene } from './scene'
import { SIZES, type Sizes } from './spots'

const LONGEST_WAIT = 150 // ms for a new text; then the row moves without it
const ARRIVED = 230 // ms: --slide and a little

interface State {
  row: NoteRow // asked for
  room: number
  base: number // px of 1rem: what the sizes follow
  scene: Scene
  ready: ReadonlySet<string> // keys of the blocks whose text is drawn
}

type Act =
  | { type: 'show'; row: NoteRow; room: number; base: number }
  | { type: 'ready'; key: string }
  | { type: 'waited' }
  | { type: 'arrived' }

const sizesAt = (base: number): Sizes => {
  const at = (px: number) => Math.round((px * base) / 16)
  const { note, card, one, two, strip, pad, gap } = SIZES
  return {
    gap: at(gap),
    strip: at(strip),
    note: at(note),
    card: at(card),
    one: at(one),
    two: at(two),
    pad: at(pad),
  }
}

function start({ row, room, base }: Pick<State, 'row' | 'room' | 'base'>) {
  const scene = nextScene(null, row, room, sizesAt(base), keyOf, () => true)
  return { row, room, base, scene, ready: new Set<string>() }
}

function reduce(state: State, act: Act): State {
  const { row, room, scene } = state
  const drawn = (
    ready: (key: string) => boolean,
    { row, room, sizes }: { row: NoteRow; room: number; sizes: Sizes }
  ) => nextScene(scene, row, room, sizes, keyOf, ready)
  const { sizes } = scene
  switch (act.type) {
    case 'show': {
      const next = {
        row: act.row,
        room: act.room,
        sizes: act.base === state.base ? sizes : sizesAt(act.base),
      }
      return {
        ...state,
        ...act,
        scene: drawn(key => state.ready.has(key), next),
      }
    }
    case 'ready': {
      if (state.ready.has(act.key)) return state
      const ready = new Set(state.ready).add(act.key)
      if (!scene.isWaiting) return { ...state, ready }
      const next = drawn(key => ready.has(key), { row, room, sizes })
      return { ...state, ready, scene: next.isWaiting ? scene : next }
    }
    case 'waited':
      return scene.isWaiting
        ? { ...state, scene: drawn(() => true, { row, room, sizes }) }
        : state
    case 'arrived': {
      if (scene.isWaiting || scene.isSettled) return state
      const still = settled(scene)
      const there = new Set(still.panels.map(panel => panel.key))
      const ready = new Set([...state.ready].filter(key => there.has(key)))
      return { ...state, scene: still, ready }
    }
  }
}

export function useScene(row: NoteRow, room: number) {
  const base = useScaled(16)
  const [state, act] = useReducer(reduce, { row, room, base }, start)
  if (state.row !== row || state.room !== room || state.base !== base)
    act({ type: 'show', row, room, base })

  const { scene } = state
  useEffect(() => {
    if (!scene.isWaiting) return
    const timer = setTimeout(() => act({ type: 'waited' }), LONGEST_WAIT)
    return () => clearTimeout(timer)
  }, [scene.isWaiting])
  useEffect(() => {
    if (scene.isWaiting || scene.isSettled) return
    const timer = setTimeout(() => act({ type: 'arrived' }), ARRIVED)
    return () => clearTimeout(timer)
  }, [scene])
  return { scene, onReady: (key: string) => act({ type: 'ready', key }) }
}
