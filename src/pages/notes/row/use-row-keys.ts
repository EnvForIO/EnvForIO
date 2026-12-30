/**
 * The keys of the row: Ctrl+Alt+Left and Right go from one to the next, and
 * Escape closes the last one, but only when nothing else has a use for it: a
 * menu, a dialog, the suggestions, a selection, a field.
 */
import { useEffect, useEffectEvent } from 'react'
import { useUIStore } from '@/store/ui-store'
import { markByKey } from './focus'
import type { Scene } from './scene'

const OVER =
  '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], .cm-tooltip-autocomplete'
const isBusy = () => document.querySelector(OVER) !== null

export function useRowKeys(
  stage: React.RefObject<HTMLDivElement | null>,
  { places }: Scene
): void {
  const go = useEffectEvent((by: -1 | 1) => {
    const { noteRow, goInRow } = useUIStore.getState()
    const to = noteRow.at + by
    if (to < 0 || to >= noteRow.items.length) return
    // Asked for by key: the focus comes along from wherever it is.
    const at = document.activeElement
    if (at instanceof HTMLElement && !stage.current?.contains(at)) at.blur()
    markByKey()
    goInRow(to, { from: places.from, to: places.to })
  })

  useEffect(() => {
    // Early: the editor has these for its own.
    const onArrow = (e: KeyboardEvent) => {
      if (stage.current?.closest('[inert]')) return // the versions lie over it
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key] as -1 | 1 | undefined
      if (!by || !e.altKey || !(e.ctrlKey || e.metaKey) || e.shiftKey) return
      e.preventDefault()
      e.stopPropagation()
      // The guard of lib/keys lets the editor see these, and so this too.
      if (!e.isComposing && !isBusy()) go(by)
    }
    // Late: whoever used it before has said so with preventDefault.
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return
      if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
      if (isBusy()) return
      const at = e.target as Element
      const isHere = at === document.body || stage.current?.contains(at)
      if (!isHere || at.closest('input, textarea')) return
      const { noteRow, closeInRow } = useUIStore.getState()
      const last = noteRow.items.at(-1)
      if (!last || noteRow.items.length < 2) return
      e.preventDefault()
      closeInRow(last)
    }
    window.addEventListener('keydown', onArrow, true)
    window.addEventListener('keydown', onEscape)
    return () => {
      window.removeEventListener('keydown', onArrow, true)
      window.removeEventListener('keydown', onEscape)
    }
  }, [stage])
}
