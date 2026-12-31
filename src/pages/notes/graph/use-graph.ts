/**
 * All that is worked out for the graph from the notes, what is hidden and what
 * is searched. Not from what is picked or pointed at: with thousands of notes
 * that must not wait for this.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { Picture } from '@/components/map/picture'
import type { NotesGraph } from '@/lib/tauri-bindings'
import { useGraphStore } from './graph-store'
import {
  around,
  finder,
  isLoose,
  only,
  webOf,
  type Thing,
  type Web,
} from './model'
import { pictureOf } from './picture'
import { useArranged, type Part } from './places'
import { rowsOf, type Row } from './rows'
import { named } from '@/i18n/words'

export interface Graph {
  all: Web
  /** What is there to show or hide: all, or what is around the centre. */
  offered: Web
  shown: Web
  rows: Row[]
  found: number | null // null: no search
  /** Null until its first places are worked out. */
  drawn: { picture: Picture; centre: string | null } | null
}

/** Null while the notes are read; `isGone`: the centre is no longer there. */
export function useGraph(
  graph: NotesGraph | undefined
): { isGone: false; graph: Graph | null } | { isGone: true; graph: null } {
  const { t } = useTranslation()
  const centre = useGraphStore(state => state.centre)
  const steps = useGraphStore(state => state.steps)
  const hidden = useGraphStore(state => state.hidden)
  const hidesLoose = useGraphStore(state => state.hidesLoose)
  const search = useGraphStore(state => state.search)
  const sort = useGraphStore(state => state.sort)

  const all = graph ? webOf(graph) : null
  // By hand: the compiler gives up on what is used on both sides of a hook,
  // and each new part is arranged anew.
  const part = useMemo(
    () => (all ? partOf(all, centre, steps, hidden) : null),
    [all, centre, steps, hidden]
  )
  const arranged = useArranged(part)
  const finds = finder(search)
  const nameOf = useCallback(
    (thing: Thing) =>
      thing.kind === 'note'
        ? thing.name
        : named(t(`noteGraph.one.${thing.kind}`), thing.name),
    [t]
  )
  const drawn = useMemo(
    () =>
      arranged && {
        picture: pictureOf(
          visible(arranged.part, hidden, hidesLoose),
          arranged.places,
          arranged.part.centre,
          finder(search),
          nameOf
        ),
        centre: arranged.part.centre,
      },
    [arranged, hidden, hidesLoose, search, nameOf]
  )
  if (all === null) return { isGone: false, graph: null }
  if (part === null) return { isGone: true, graph: null }
  const shown = visible(part, hidden, hidesLoose)
  return {
    isGone: false,
    graph: {
      all,
      offered: centre === null ? all : around(all, centre, steps),
      shown,
      rows: rowsOf(shown, centre, sort, finds),
      found: finds && shown.things.filter(finds).length,
      drawn,
    },
  }
}

const shows = (hidden: string[], centre: string | null) => (thing: Thing) =>
  !hidden.includes(thing.kind) || thing.id === centre

/** What gets places. Of all notes that is everything, so hiding some moves
 *  nothing; around one thing only what is reached over what is shown. Null
 *  when the centre is no longer there. */
const partOf = (
  all: Web,
  centre: string | null,
  steps: number,
  hidden: string[]
): Part | null => {
  if (centre === null) return { web: all, centre }
  if (!all.things.some(thing => thing.id === centre)) return null
  const web = only(all, shows(hidden, centre))
  return { web: around(web, centre, steps), centre }
}

function visible({ web, centre }: Part, hidden: string[], hidesLoose: boolean) {
  const kinds = only(web, shows(hidden, centre))
  return hidesLoose && centre === null
    ? only(kinds, thing => !isLoose(thing))
    : kinds
}
