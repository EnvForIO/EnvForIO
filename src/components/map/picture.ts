/**
 * What a map shows, whatever it is a map of: dots with names, and lines
 * between them. The paper map and the graph of the notes each make one of
 * their own data; everything else in this folder only knows this.
 */
export interface Placed {
  id: string
  x: number // the centre is at 0, 0
  y: number
  r: number
}

export interface Dot extends Placed {
  title: string // shown at the pointer
  label: string[] // written beside it, in lines
  kind: string | null // says its colour, together with `tone`
  tone: number | null // 0..1, for a colour that goes from one to another
  hasRing: boolean
  isHollow: boolean
  rest: number // its light while nothing is pointed at, 0..1
}

export interface Line {
  a: string
  b: string
  strength: number // of its pull on a dragged dot, 0..1
  ink: number // opacity at rest
  least: number // how much of the opacity that more contrast asks for
}

export interface Picture {
  centre: string | null
  dots: Dot[]
  lines: Line[]
  /** Who gets a name first, and how many of them always have one. The others
   *  need a radius of `from` px on screen. */
  names: { ids: string[]; always: number; from: number }
}
