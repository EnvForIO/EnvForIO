/**
 * The one interface to what draws diagrams: a source and a theme go in, a
 * drawing or what is wrong comes out. Plain data, as it goes to a frame and
 * back (`engine.ts`).
 */
export interface DiagramTheme {
  isDark: boolean
  font: string
  background: string
  text: string
  /** Lines, and words beside them. */
  line: string
  box: string
  boxText: string
  /** A pale fill for a group of boxes, and a hairline. */
  group: string
  border: string
  late: string
  /** Eight colours to tell things apart: `--data-*`, next to each other as
   *  different as they can be. */
  data: readonly string[]
}

/** Each has a sentence, `diagram.wrong.<name>` in the texts. */
export type ProblemName =
  | 'empty'
  | 'noKind'
  | 'unknownKind'
  | 'unclosed'
  | 'unfinished'
  | 'unexpected'
  | 'unknownName'
  | 'inQuotes'
  | 'onlyEnglish'
  | 'notSo'
  | 'tooLarge'
  | 'tooLong'
  | 'unsafe'
  | 'failed'

export interface Problem {
  name: ProblemName
  line: number | null // of the source without its fences, from 1
  values?: Record<string, string>
  /** In the drawer's own words, which are English. */
  details?: string
}

export type Drawing = { svg: string } | { problem: Problem }

/** `width`: what a chart is drawn for (`kind.ts`), in px; else 0. */
export type Draw = (
  source: string,
  theme: DiagramTheme,
  width: number
) => Promise<Drawing>
