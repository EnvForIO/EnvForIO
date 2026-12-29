/**
 * What the picture and the list of the graph share: which things and links
 * are shown, and how many links each has.
 */
import { folderOf } from '@/lib/note-path'
import type { LinkTarget, NotesGraph } from '@/lib/tauri-bindings'

export const KINDS = [
  'note',
  'idea',
  'paper',
  'project',
  'run',
  'missing',
] as const
export type Kind = (typeof KINDS)[number]

export interface Thing {
  id: string
  name: string
  kind: Kind
  target: LinkTarget
  folder: string // of a note
  to: number // how many things it links to
  from: number // how many notes link to it
}

export interface Tie {
  from: string
  to: string
}

export interface Web {
  things: Thing[]
  ties: Tie[]
}

const kindOf = ({ type }: LinkTarget): Kind => {
  switch (type) {
    case 'Idea':
      return 'idea'
    case 'Project':
      return 'project'
    case 'Paper':
    case 'ZoteroItem':
      return 'paper'
    case 'Run':
      return 'run'
    case 'Missing':
      return 'missing'
    default:
      return 'note'
  }
}

/** The numbers of links, counted on what is there. */
function counted(things: Thing[], ties: Tie[]): Web {
  const to = new Map<string, number>()
  const from = new Map<string, number>()
  for (const tie of ties) {
    to.set(tie.from, (to.get(tie.from) ?? 0) + 1)
    from.set(tie.to, (from.get(tie.to) ?? 0) + 1)
  }
  return {
    things: things.map(thing => ({
      ...thing,
      to: to.get(thing.id) ?? 0,
      from: from.get(thing.id) ?? 0,
    })),
    ties,
  }
}

// The same object for the same answer, as its places are kept by it.
const webs = new WeakMap<NotesGraph, Web>()

export function webOf(graph: NotesGraph): Web {
  const web = webs.get(graph) ?? readWeb(graph)
  webs.set(graph, web)
  return web
}

function readWeb({ nodes, links }: NotesGraph): Web {
  const things = nodes.map(({ id, name, target }) => ({
    id,
    name,
    target,
    kind: kindOf(target),
    folder: target.type === 'Note' ? folderOf(target.path) : '',
    to: 0,
    from: 0,
  }))
  const ties = links.flatMap(([a = -1, b = -1]) => {
    const [from, to] = [things[a], things[b]]
    return from && to ? { from: from.id, to: to.id } : []
  })
  return counted(things, ties)
}

/** Only the things that `fits`, and the links between them. */
export function only(web: Web, fits: (thing: Thing) => boolean): Web {
  const things = web.things.filter(fits)
  if (things.length === web.things.length) return web
  const ids = new Set(things.map(thing => thing.id))
  return counted(
    things,
    web.ties.filter(tie => ids.has(tie.from) && ids.has(tie.to))
  )
}

export const linksOf = (thing: Thing) => thing.to + thing.from
export const isLoose = (thing: Thing) => linksOf(thing) === 0

/** How many steps each thing is from `centre`, up to `most`, itself with 0. */
export function stepsFrom(
  { ties }: Web,
  centre: string,
  most: number
): Map<string, number> {
  const steps = new Map([[centre, 0]])
  for (let step = 1; step <= most; step++) {
    const reached = ties.flatMap(({ from, to }) => [
      ...(steps.get(from) === step - 1 && !steps.has(to) ? [to] : []),
      ...(steps.get(to) === step - 1 && !steps.has(from) ? [from] : []),
    ])
    for (const id of reached) steps.set(id, step)
  }
  return steps
}

/** What is up to `steps` links from `centre`, that first. */
export function around(web: Web, centre: string, steps: number): Web {
  const near = stepsFrom(web, centre, steps)
  const part = only(web, thing => near.has(thing.id))
  const first = (thing: Thing) => near.get(thing.id) ?? 0
  return {
    ...part,
    things: [...part.things].sort((a, b) => first(a) - first(b)),
  }
}

/** The folder of each note whose name others have too, by id. `isShort`: only
 *  as much of its end as tells them apart. */
export function foldersOf(things: Thing[], isShort = false) {
  const byName = new Map<string, Thing[]>()
  for (const thing of things)
    byName.set(thing.name, [...(byName.get(thing.name) ?? []), thing])
  const folders = new Map<string, string>()
  const end = (folder: string, parts: number) =>
    folder.split('/').slice(-parts).join('/')
  for (const same of byName.values()) {
    if (same.length < 2) continue
    for (const { id, folder } of same) {
      if (folder === '') continue // at the top, the only one without
      let parts = isShort ? 1 : Infinity
      const isShared = () =>
        same.some(
          o => o.id !== id && end(o.folder, parts) === end(folder, parts)
        )
      while (parts < folder.split('/').length && isShared()) parts++
      folders.set(id, end(folder, parts))
    }
  }
  return folders
}

/** Whether a name has every word of a search, in any order. */
export function finder(search: string): ((thing: Thing) => boolean) | null {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return null
  return ({ name }) => {
    const text = name.toLowerCase()
    return words.every(word => text.includes(word))
  }
}
