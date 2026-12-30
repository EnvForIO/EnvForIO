/** Follows a link from something in the row: beside it, or in its place. */
import type { LinkOpening } from '@/components/note-editor'
import type { RowThing } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { followLinkTo } from '../follow-link'

/** The link clicked last, so that it stays at its height while its note gets
 *  another width; see `RowPanel.tsx`. */
let clicked: HTMLElement | null = null
export const clickedLink = () => clicked
export const forgetClicked = (): void => void (clicked = null)

export async function followFrom(
  from: RowThing,
  path: string, // of the note the link is in
  target: string,
  { inPlace, element }: LinkOpening
): Promise<void> {
  await followLinkTo(path, target, (thing, focus) => {
    clicked = element ?? null
    // A click on a link leaves the focus where it was; a click in the row
    // means that one goes on there.
    const at = document.activeElement
    if (element && at instanceof HTMLElement && !at.closest('.note-row'))
      at.blur()
    useUIStore
      .getState()
      .openBeside(from, thing, { via: target, inPlace, focus })
  })
}

/** For a row in a list, "Linked from" for example. */
export const openFrom = (
  from: RowThing,
  thing: RowThing,
  e?: React.MouseEvent
): void =>
  useUIStore
    .getState()
    .openBeside(from, thing, { inPlace: !!e && (e.ctrlKey || e.metaKey) })
