/** What a typed day says, before it is known which day that is. */
export type Said =
  | { kind: 'date'; month: number; day: number; year?: number } // month from 0
  | { kind: 'nth'; day: number } // "15"
  | { kind: 'away'; days: number } // "tomorrow", "+3", "3天前" is -3
  | { kind: 'months'; count: number } // "两个月后"
  /** `week`: 0 this one, 1 the next, -1 the last; without: the nearest. */
  | { kind: 'weekday'; day: number; week?: number } // day from Sunday, 0
  | { kind: 'week'; week: number } // "next week"
  | { kind: 'monthEnd'; month: number } // 0 this one, 1 the next
  | { kind: 'yearEnd' }

/** One form for the ways to type the same: "１月１５日" and "1月15日". */
export const plain = (typed: string): string =>
  typed
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s,]+/g, ' ')
    .trim()
