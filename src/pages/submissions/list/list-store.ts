/**
 * What the list of submissions remembers: how it is grouped and what is
 * folded, there and on a paper's page, on this PC; what it is filtered to, where it was left and which
 * papers it asks about ("What does it say now?"), while the app runs.
 */
import { create } from 'zustand'
import { useUIStore } from '@/store/ui-store'
import { useNoteDrafts } from './note-draft'
import {
  GROUPINGS,
  ORDERS,
  type Figure,
  type Grouping,
  type Order,
  type Role,
} from './tally'

const KEY = 'submission-list'

type Folded = Partial<Record<Grouping, string[]>> // the groups' keys

interface Kept {
  by: Grouping
  order: Order
  folded: Folded
  /** On a paper's page, scores, dates and history while reviews are answered. */
  isAboutFolded: boolean
}

function saved(): Kept {
  const first: Kept = {
    by: 'publisher',
    order: 'next',
    folded: {},
    isAboutFolded: false,
  }
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>
    return {
      by: GROUPINGS.find(by => by === kept.by) ?? first.by,
      order: ORDERS.find(order => order === kept.order) ?? first.order,
      folded: kept.folded ?? first.folded,
      isAboutFolded: kept.isAboutFolded ?? first.isAboutFolded,
    }
  } catch {
    return first
  }
}

function keep({ by, order, folded, isAboutFolded }: Kept): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ by, order, folded, isAboutFolded })
    )
  } catch {
    // Only a convenience: next time all is open again.
  }
}

/** A paper's line above, in "Needs you", its row in the list, or its own
 *  page. */
export type Place = 'needs' | 'row' | 'page'

export interface Asked {
  id: number
  place: Place
}

interface ListState extends Kept {
  figure: Figure
  role: Role | null
  /** The papers it asks about, one after the other. */
  asked: Asked[]
  /** Of how many it asks, with those answered. */
  askedOf: number
  /** The line of a paper that was deleted: Undo brings back both it and the
   *  focus on it. */
  deleted: string | null
  /** The line the keyboard was on last, and how far the page was scrolled. */
  last: string | null
  top: number // px
  /** The paper whose page was open: its line gets the focus. */
  backFrom: number | null
  setBy: (by: Grouping) => void
  setOrder: (order: Order) => void
  /** Folds these groups, or opens them. */
  fold: (keys: string[], isFolded: boolean) => void
  foldAbout: (isFolded: boolean) => void
  setFigure: (figure: Figure) => void
  setRole: (role: Role | null) => void
  ask: (asked: Asked[]) => void
  /** The list, from any page, which asks about these one after the other. */
  lookThrough: (ids: number[]) => void
  /** `order`: the papers there are, from top to bottom. What is gone is not
   *  asked about. `sort`: from the top on. */
  tidy: (order: number[], sort: boolean) => void
  /** The first one is answered, or left. */
  answered: () => void
  /** The first question goes to the page of its paper; the others wait. */
  toPage: () => void
  /** "Cancel" for all of them. */
  stopAsking: () => void
  setDeleted: (key: string | null) => void
  leaveAt: (place: {
    last?: string
    top?: number
    backFrom?: number | null
  }) => void
}

export const useSubmissionList = create<ListState>()((set, get) => ({
  ...saved(),
  figure: 'papers',
  role: null,
  asked: [],
  askedOf: 0,
  deleted: null,
  last: null,
  top: 0,
  backFrom: null,
  setBy: by => {
    set({ by })
    keep(get())
  },
  setOrder: order => {
    set({ order })
    keep(get())
  },
  fold: (keys, isFolded) => {
    const { by, folded } = get()
    const others = (folded[by] ?? []).filter(key => !keys.includes(key))
    const now = isFolded ? [...others, ...keys] : others
    set({ folded: { ...folded, [by]: now } })
    keep(get())
  },
  foldAbout: isAboutFolded => {
    set({ isAboutFolded })
    keep(get())
  },
  setFigure: figure =>
    set(({ asked }) => ({
      figure,
      // "Needs you" is not there beside its own filter.
      asked:
        figure === 'needYou'
          ? asked.map(one =>
              one.place === 'needs' ? { ...one, place: 'row' as const } : one
            )
          : asked,
    })),
  setRole: role => set({ role }),
  ask: asked => set({ asked, askedOf: asked.length }),
  lookThrough: ids => {
    const asked = ids.map(id => ({ id, place: 'row' as const }))
    // No filter, which could hide one of them.
    set({
      asked,
      askedOf: asked.length,
      figure: 'papers',
      role: null,
      backFrom: null,
    })
    useUIStore.getState().openSubmission(null)
  },
  tidy: (order, sort) => {
    const { asked, askedOf } = get()
    const { drafts } = useNoteDrafts.getState()
    const left = asked
      .filter(({ id }) => order.includes(id))
      // Back from its page, where it was not answered.
      .filter(({ id, place }) => !sort || place !== 'page' || id in drafts)
      .map(one =>
        sort && one.place === 'page' ? { ...one, place: 'row' as const } : one
      )
    if (sort) left.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    if (
      left.length === asked.length &&
      left.every((one, i) => one === asked[i])
    )
      return
    set({ asked: left, askedOf: askedOf - (asked.length - left.length) })
  },
  answered: () => set(state => ({ asked: state.asked.slice(1) })),
  toPage: () => {
    const [first, ...others] = get().asked
    if (!first) return
    set({ asked: [{ ...first, place: 'page' }, ...others] })
    useUIStore.getState().openSubmission(first.id)
  },
  stopAsking: () => set({ asked: [] }),
  setDeleted: deleted => set({ deleted }),
  leaveAt: place => set(place),
}))
