/**
 * How wide the text of a note is, and when that has changed. Not at every
 * pixel: a pane that slides or is dragged comes to rest first.
 */
import type { EditorView } from '@codemirror/view'

const REST = 200 // ms without another change

export function roomIn({ contentDOM }: EditorView): number {
  const { paddingLeft, paddingRight } = getComputedStyle(contentDOM)
  const pad = (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0)
  return Math.max(0, contentDOM.clientWidth - pad)
}

/** Returns how to stop. */
export function onRoom(view: EditorView, listener: () => void): () => void {
  if (!('ResizeObserver' in window)) return () => undefined
  let last = roomIn(view)
  let timer: ReturnType<typeof setTimeout> | undefined
  const sized = new ResizeObserver(() => {
    clearTimeout(timer)
    // The first time is when it is laid out at all: nothing to wait for.
    timer = setTimeout(
      () => {
        const now = roomIn(view)
        if (now === last || now === 0) return
        last = now
        listener()
      },
      last === 0 ? 0 : REST
    )
  })
  sized.observe(view.contentDOM)
  return () => {
    clearTimeout(timer)
    sized.disconnect()
  }
}
