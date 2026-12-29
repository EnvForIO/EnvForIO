/**
 * How much the head of the small card can say in one line. The day beside the
 * tabs is never cut for them, and no tab is ever missing: with less room,
 * Submissions and GPUs become signs, then "Back to today" does, then Tasks and
 * Month too, and at last the signs stand closer. A day with its year needs
 * more than a narrow card has beside them: the tabs then get a second line.
 */
import type { DeskCard } from '@/lib/tauri-bindings'

/** From the most said to the least. */
export const LOOKS = [
  { names: ['todo', 'month', 'papers', 'gpus'], back: 'text', pad: 'wide' },
  { names: ['todo', 'month', 'gpus'], back: 'text', pad: 'wide' },
  { names: ['todo', 'month'], back: 'text', pad: 'wide' },
  { names: ['todo', 'month'], back: 'sign', pad: 'wide' },
  { names: [], back: 'text', pad: 'wide' },
  { names: [], back: 'sign', pad: 'wide' },
  { names: [], back: 'sign', pad: 'tight' },
] as const satisfies {
  names: DeskCard[]
  back: 'text' | 'sign'
  pad: 'wide' | 'tight'
}[]

export type Look = (typeof LOOKS)[number] | typeof STACKED

/** In px, as measured. */
export interface Widths {
  room: number // of the line
  gap: number // between its parts
  day: number
  name: Partial<Record<DeskCard, number>> // of the tabs that are there
  sign: Record<Look['pad'], number>
  edge: number // of the tabs' ground, both sides
  back: Record<Look['back'], number> | null // null: it is today
  out: number // the button at the end
}

export function needed(look: Look, w: Widths): number {
  const names: readonly string[] = look.names
  const tabs = Object.entries(w.name).reduce(
    (sum, [tab, name]) => sum + (names.includes(tab) ? name : w.sign[look.pad]),
    w.edge
  )
  const parts = [w.day, w.back?.[look.back], tabs, w.out].filter(
    part => part !== undefined
  )
  return parts.reduce((sum, part) => sum + part, 0) + w.gap * (parts.length - 1)
}

/** The day and the buttons over the tabs. */
export const STACKED = { names: [], back: 'sign', pad: 'wide' } as const

export const fitting = (w: Widths): Look =>
  LOOKS.find(look => needed(look, w) <= w.room) ?? STACKED
