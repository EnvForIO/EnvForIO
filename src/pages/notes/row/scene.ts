/**
 * What the row looks like from one moment to the next: the blocks that stay,
 * come and go, and how each one moves. Pure; `NoteRow.tsx` draws it.
 *
 * Notable rules:
 * - a new block is drawn out of sight first, and nothing moves until its text
 *   is there: drawing a long note takes longer than a frame
 * - only `transform` and `opacity` move. A block gets its new width at once,
 *   at the start
 * - what a new block takes the place of stays under it until it has arrived
 */
import type { NoteRow, RowItem } from '@/store/note-row'
import { placesOf, type Places, type Sizes } from './spots'

export interface Panel {
  key: string
  item: RowItem
  /** Its place in the row; null: on its way out. */
  index: number | null
  x: number // px
  width: number | null // null: a strip
  /** The width of what is in it, also while it is a strip. */
  body: number
  lines: number | null
  isHidden: boolean
  more: number
  look: 'here' | 'coming' | 'under' | 'going'
  move: 'none' | 'near' | 'far'
  /** In the place of another: its content rises a little. */
  rises: boolean
}

export interface Scene {
  row: NoteRow // drawn
  room: number // px
  sizes: Sizes
  panels: Panel[]
  places: Places
  /** Waits for the text of new blocks. */
  isWaiting: boolean
  /** Nothing moves any more. */
  isSettled: boolean
}

const FIRST_BODY = 474 // px, of a strip that was never whole

/** Those that go stay behind the one they stood behind: moving a node in the
 *  page would scroll it to its top. */
function inOrder(before: Panel[], next: Panel[], going: Panel[]): Panel[] {
  const panels = [...next]
  for (const panel of going) {
    const at = before.findIndex(({ key }) => key === panel.key)
    const earlier = before.slice(0, at).map(({ key }) => key)
    const behind = panels.reduce(
      (last, { key }, i) => (earlier.includes(key) ? i : last),
      -1
    )
    panels.splice(behind + 1, 0, panel)
  }
  return panels
}

export function nextScene(
  last: Scene | null,
  row: NoteRow,
  room: number,
  sizes: Sizes,
  keyOf: (item: RowItem) => string,
  isReady: (key: string) => boolean
): Scene {
  const places = placesOf(row, room, sizes)
  const known = new Map(last?.panels.map(panel => [panel.key, panel]))
  const isStill = !last || last.room !== room || last.sizes !== sizes
  const near = sizes.strip - 4 // 2rem

  const goals = row.items.map((item, index) => {
    const key = keyOf(item)
    const { x, width, isHidden, more } = places.spots[index] ?? {
      x: 0,
      width: null,
      isHidden: true,
      more: 0,
    }
    const now = known.get(key)
    const was = now?.look === 'coming' ? undefined : now
    const panel: Panel = {
      key,
      item,
      index,
      x,
      width,
      body: width ?? was?.body ?? Math.min(room, FIRST_BODY),
      lines: width === null ? (was?.lines ?? null) : places.lines,
      isHidden,
      more,
      look: 'here',
      move: 'none',
      rises: false,
    }
    return { panel, was }
  })
  const drawn = { row, room, sizes, places, isWaiting: false }
  if (isStill)
    return { ...drawn, panels: goals.map(g => g.panel), isSettled: true }

  // How far the row moves, by one that was here and stays.
  const shift = goals.reduce((most, { panel, was }) => {
    const by = was?.look === 'here' ? was.x - panel.x : 0
    return Math.abs(by) > Math.abs(most) ? by : most
  }, 0)
  const comes = goals.some(goal => !goal.was)
  const isSwap = comes && row.isSwapped

  if (goals.some(({ panel, was }) => !was && !isReady(panel.key))) {
    const coming = goals
      .filter(goal => !goal.was)
      .map(({ panel }): Panel => {
        const isMoving = panel.width !== null && !isSwap
        const start = Math.min(
          room - panel.x + sizes.gap,
          Math.max(near, shift)
        )
        return {
          ...panel,
          x: panel.x + (isMoving ? start : 0),
          look: 'coming',
        }
      })
    const stay = last.panels.filter(panel => panel.look !== 'coming')
    // In the order of the row to be.
    const all = goals.flatMap(({ panel }) => {
      const one = [...coming, ...stay].find(({ key }) => key === panel.key)
      return one ? [one] : []
    })
    const others = stay.filter(panel => !all.includes(panel))
    return {
      ...last,
      panels: inOrder(last.panels, all, others),
      isWaiting: true,
    }
  }

  const panels = goals.map(({ panel, was }): Panel => {
    if (!was && (isSwap || panel.width === null))
      return { ...panel, rises: isSwap }
    const by = was ? Math.abs(was.x - panel.x) : 0
    const isFar = Math.abs(shift) > near || by > near + 1
    return { ...panel, move: isFar ? 'far' : 'near' }
  })
  const keys = new Set(panels.map(panel => panel.key))
  const gone = last.panels.filter(
    ({ key, look }) => !keys.has(key) && look !== 'coming'
  )
  const going = isSwap
    ? []
    : gone.map((panel): Panel => {
        if (panel.index === null) return panel // already
        if (comes) return { ...panel, index: null, look: 'under' }
        return {
          ...panel,
          index: null,
          x: panel.x + Math.max(near, -shift),
          look: 'going',
          move: Math.abs(shift) > near ? 'far' : 'near',
        }
      })
  return {
    ...drawn,
    panels: inOrder(last.panels, panels, going),
    isSettled: false,
  }
}

/** All has arrived. */
export const settled = (scene: Scene): Scene => ({
  ...scene,
  panels: scene.panels
    .filter(panel => panel.index !== null)
    .map(panel => ({ ...panel, move: 'none', rises: false })),
  isSettled: true,
})
