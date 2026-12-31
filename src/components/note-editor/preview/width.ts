/**
 * Keeps what is read in its place while the text gets another width, and with
 * it other lines: a link that was clicked, else the first line in sight.
 *
 * CodeMirror keeps the paragraph at the top, which is not enough: in a long
 * one the words in sight would go up or down with the number of its lines.
 *
 * The place is remembered until the reader scrolls or types, so going back to
 * an earlier width shows the very same lines again.
 */
import type { Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

const INTO_LINE = 14 // px, to hit the letters of the first whole line

interface Held {
  doc: Text
  pos: number
  y: number // px below the top of the scroller
  scrollTop: number // as it was left; another one is the reader's own
}

export function widthKeeper(view: EditorView) {
  const box = view.scrollDOM
  let held: Held | null = null
  const topOf = (pos: number) => {
    const at = view.coordsAtPos(pos, 1) // brings its layout up to date first
    return at && at.top - box.getBoundingClientRect().top
  }

  const placeOf = (
    link: HTMLElement | null
  ): Omit<Held, 'scrollTop'> | null => {
    const { doc } = view.state
    if (link?.isConnected && view.contentDOM.contains(link)) {
      const y =
        link.getBoundingClientRect().top - box.getBoundingClientRect().top
      return { doc, pos: view.posAtDOM(link), y }
    }
    const isHeld =
      held && held.doc === doc && Math.abs(box.scrollTop - held.scrollTop) <= 1
    if (isHeld) return held
    if (box.scrollTop === 0) return null
    const { left } = view.contentDOM.getBoundingClientRect()
    const { top } = box.getBoundingClientRect()
    const pad = parseFloat(getComputedStyle(view.contentDOM).paddingLeft) || 0
    const pos = view.posAtCoords(
      { x: left + pad + 1, y: top + INTO_LINE },
      false
    )
    const y = topOf(pos)
    return y === null ? null : { doc, pos, y }
  }

  return (change: () => void, link: HTMLElement | null): void => {
    if (!view.dom.isConnected) return change()
    const place = placeOf(link)
    change()
    if (!view.dom.isConnected) return
    held = null
    if (!place) return
    const { pos } = place
    view.requestMeasure()
    if (topOf(pos) === null)
      // Its lines are not drawn any more.
      view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'start' }) })
    // A link low in the text may have come under the edge of a lower box.
    const lowest = box.clientHeight - 2 * view.defaultLineHeight
    const y = Math.max(Math.min(place.y, lowest), -view.defaultLineHeight * 20)
    // Twice: scrolling can draw lines that are higher than was thought.
    for (let i = 0; i < 2; i++) {
      const now = topOf(pos)
      if (now === null || Math.abs(now - y) < 0.5) break
      box.scrollTop += now - y
      view.requestMeasure()
    }
    held = { ...place, scrollTop: box.scrollTop }
  }
}
