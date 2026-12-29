/** Each kind of thing has one colour, on the canvas and in the list. */
import type { ReadColours } from '@/components/map/colours'
import { KINDS, type Kind } from './model'

const TOKENS: Record<Kind, string> = {
  note: '--primary',
  idea: '--data-violet',
  paper: '--data-blue',
  project: '--data-terracotta',
  run: '--data-sand',
  missing: '--data-slate',
}

export const colourVar = (kind: Kind): string => `var(${TOKENS[kind]})`

export const graphColours: ReadColours = read => {
  const all = new Map<string | null, ReturnType<typeof read>>(
    KINDS.map(kind => [kind, read(TOKENS[kind])])
  )
  const other = read('--map-unknown')
  return ({ kind }) => all.get(kind) ?? other
}
