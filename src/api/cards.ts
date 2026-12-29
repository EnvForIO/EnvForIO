/**
 * Mini mode's four cards: which of them have a window of their own on the
 * desktop, and which of those stay on top. Rust tells every window of a
 * change.
 */
import { useQuery } from '@tanstack/react-query'
import { useInvalidateOn } from '@/hooks/useInvalidateOn'
import { commands, type CardState, type DeskCard } from '@/lib/tauri-bindings'

/** Emitted by `desktop::cards` in Rust. */
const CHANGED = 'cards-changed'
const KEY = ['cards'] as const

/** The cards in the order of the tabs. */
export function useCards(): CardState[] | undefined {
  useInvalidateOn(CHANGED, KEY)
  return useQuery({ queryKey: KEY, queryFn: () => commands.listCards() }).data
}

/** `day`: the picked one, if it is not today. */
export const takeOut = (card: DeskCard, day: string | null) =>
  void commands.takeOutCard(card, day)

export const putBack = (card: DeskCard) => void commands.putCardBack(card)
