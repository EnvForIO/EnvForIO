/**
 * What is being dragged over the hours. A page may not read what a drag
 * carries before the drop, but where to show it depends on it. A task from
 * a list has no block yet: half an hour, held at its top.
 */
const FROM_A_LIST = { minutes: 30, grab: 0 }

/** `grab`: how far down the block it is held, in px. */
export const dragged = { ...FROM_A_LIST }

export const startDrag = (minutes: number, grab: number) =>
  Object.assign(dragged, { minutes, grab })

export const endDrag = () => Object.assign(dragged, FROM_A_LIST)
