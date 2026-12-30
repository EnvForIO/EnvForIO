/** Gives the keyboard back to the notes, for what lies over them. */
let used: (() => void) | null = null

/** The block in use says how; returns how to take that back. */
export function setUsed(focus: () => void): () => void {
  used = focus
  return () => {
    if (used === focus) used = null
  }
}

export const focusInUse = (): void => used?.()

/** The next move of the focus is by key: then it is shown (`row.css`). */
let isByKey = false
export function markByKey(): void {
  isByKey = true
}
export function takeByKey(): boolean {
  const was = isByKey
  isByKey = false
  return was
}
