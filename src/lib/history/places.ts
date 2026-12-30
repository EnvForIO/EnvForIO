/**
 * What a place of the app is: the page, the thing open in it and what was
 * selected, taken from the stores and put back into them. A place holds only
 * what its own page uses, so going back to one page leaves the others as
 * they are now.
 */
import type { QueryClient } from '@tanstack/react-query'
import {
  commands,
  type AppError,
  type Result,
  type ZoteroItem,
} from '@/lib/tauri-bindings'
import { paperIdOf } from '@/pages/papers/map/model'
import { pathOf, useGraphStore } from '@/pages/notes/graph/graph-store'
import { useMapStore } from '@/pages/papers/map/map-store'
import { useJobStore } from '@/store/job-store'
import { useLibraryStore } from '@/store/library-store'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { nameOfThing, notesIn } from '@/store/note-row'
import type { Thing } from './recent'

type UI = ReturnType<typeof useUIStore.getState>
type Library = ReturnType<typeof useLibraryStore.getState>
type Job = ReturnType<typeof useJobStore.getState>
type Map = ReturnType<typeof useMapStore.getState>
type Graph = ReturnType<typeof useGraphStore.getState>

export interface Place {
  ui: Partial<UI> & Pick<UI, 'page' | 'selectedTaskId'>
  library?: Pick<Library, 'focusItemKey' | 'view' | 'typed' | 'chosen'> &
    Pick<Library, 'onMap' | 'own'>
  map?: Pick<Map, 'paper' | 'picked'>
  graph?: Pick<Graph, 'centre' | 'picked'>
  job?: Pick<Job, 'openMachine' | 'pastOpen'>
}

function pick<T, K extends keyof T>(from: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map(key => [key, from[key]])) as Pick<T, K>
}

/** The place shown now. */
export function currentPlace(): Place {
  const ui = useUIStore.getState()
  const always = pick(
    ui,
    'page',
    'selectedProjectId',
    'selectedTaskId',
    'rightSidebarVisible'
  )
  const and = <K extends keyof UI>(...keys: K[]): Place => ({
    ui: { ...always, ...pick(ui, ...keys) },
  })
  switch (ui.page) {
    case null:
      return and('selectedView')
    case 'calendar':
      return and('calendarDate', 'calendarMode')
    case 'ideas':
      return and('researchTab', 'focusIdeaId', 'ideaFilter')
    case 'submissions':
      return and('researchTab', 'submissionId')
    case 'notes':
      return and('notePath', 'noteRow')
    case 'papers':
      return {
        ...and('researchTab', 'focusPaperId'),
        library: pick(
          useLibraryStore.getState(),
          'focusItemKey',
          'view',
          'typed',
          'chosen',
          'onMap',
          'own'
        ),
      }
    case 'paperMap':
      return { ...and(), map: pick(useMapStore.getState(), 'paper', 'picked') }
    case 'noteGraph':
      return {
        ...and(),
        graph: pick(useGraphStore.getState(), 'centre', 'picked'),
      }
    case 'research':
      return and('researchTab')
    case 'monitor':
      return {
        ...and(),
        job: pick(useJobStore.getState(), 'openMachine', 'pastOpen'),
      }
    default:
      return and()
  }
}

/** Puts a place back on screen. */
export function show({ ui, library, map, graph, job }: Place): void {
  if (library)
    useLibraryStore.setState({ ...library, reveal: library.chosen.cursor })
  if (map) useMapStore.setState(map)
  if (graph) useGraphStore.setState(graph)
  if (job) useJobStore.setState(job)
  if (ui.page === 'notes') useNotesStore.getState().setSearch('')
  useUIStore.setState({
    ...ui,
    noteFocus: null,
    noteFound: null,
    paperNotesAfter: null,
  })
}

// ---------------------------------------------------------------------------
// The thing in it

/** The paper open in the Library, as the Library's list knows it. */
function openPaper({ ui, library }: Place, client: QueryClient): string | null {
  const linked = ui.focusPaperId ?? null
  if (linked === null) {
    const own = library?.own.id ?? null // without Zotero
    return (
      library?.focusItemKey ??
      library?.chosen.ids[0] ??
      (own === null ? null : `paper-${own}`)
    )
  }
  // The same paper may be opened by a link and then from the list.
  const items = client
    .getQueriesData<ZoteroItem[]>({ queryKey: ['papers', 'zotero', 'items'] })
    .flatMap(([, items]) => items ?? [])
  const item = items.find(i => i.paperId === linked && i.copyOf === null)
  return item?.key ?? `paper-${linked}`
}

/** The thing open in a place, if there is one. */
export function thingOf(place: Place, client: QueryClient): Thing | null {
  const { ui } = place
  const { focusIdeaId, notePath, selectedProjectId } = ui
  if (ui.page === null && selectedProjectId != null)
    return { kind: 'project', id: selectedProjectId }
  if (ui.page === 'ideas' && focusIdeaId != null)
    return { kind: 'idea', id: focusIdeaId }
  if (ui.page === 'submissions' && ui.submissionId != null)
    return { kind: 'submission', id: ui.submissionId }
  if (ui.page === 'notes' && notePath) return { kind: 'note', id: notePath }
  const paper = ui.page === 'papers' ? openPaper(place, client) : null
  return paper === null ? null : { kind: 'paper', id: paper }
}

/** "page:thing": two places with the same name are the same place. */
export function nameOf(place: Place, client: QueryClient): string {
  const { ui, library, map, graph, job } = place
  const of = (thing: string | number | null | undefined) =>
    thing == null ? '' : `:${String(thing)}`
  switch (ui.page) {
    case null:
      return ui.selectedProjectId == null
        ? `list:${ui.selectedView}`
        : `project:${ui.selectedProjectId}`
    case 'calendar':
      return `calendar:${ui.calendarDate ?? 'today'}`
    case 'ideas':
      return `ideas${of(ui.focusIdeaId)}`
    case 'notes':
      // Going to another of the row is no step. A row does not count as a list
      // one walks through (`trail.ts`): opening one beside it is always meant.
      return ui.noteRow && ui.noteRow.items.length > 1
        ? `noteRow:${ui.noteRow.items.map(nameOfThing).join('|')}`
        : `notes${of(ui.notePath)}`
    case 'papers':
      return `papers:${openPaper(place, client) ?? JSON.stringify(library?.view)}`
    case 'paperMap':
      return `paperMap${of(map?.paper?.id)}`
    case 'noteGraph':
      return `noteGraph:${graph?.centre ?? 'all'}`
    case 'submissions':
      // All of them are a stop too, as in the Monitor.
      return `submissions:${ui.submissionId ?? 'all'}`
    case 'monitor':
      // Always with a thing: the bare name of a page is no stop (`trail.ts`).
      return `monitor:${job?.openMachine ?? (job?.pastOpen ? 'past' : 'all')}`
    default:
      return ui.page
  }
}

/** False only when it is known to be gone, not when asking failed. */
async function answers(
  ask: () => Promise<Result<unknown, AppError>>
): Promise<boolean> {
  const result = await ask()
  // "no longer in Zotero" is Invalid.
  return (
    result.status === 'ok' ||
    !['NotFound', 'Invalid'].includes(result.error.type)
  )
}

const hasPaper = (id: string) => {
  const own = paperIdOf(id)
  return answers(() =>
    own === null ? commands.getZoteroItem(id) : commands.getPaper(own)
  )
}

/** Whether the thing of a place was not deleted since. */
export async function isThere(
  place: Place,
  client: QueryClient
): Promise<boolean> {
  const { ui, library, map, graph } = place
  if (ui.page === null && ui.selectedProjectId != null) {
    const projects = await commands.listProjects()
    return (
      projects.status !== 'ok' ||
      projects.data.some(p => p.id === ui.selectedProjectId)
    )
  }
  if (ui.page === 'ideas' && ui.focusIdeaId != null) {
    const id = ui.focusIdeaId
    return answers(() => commands.getIdea(id))
  }
  if (ui.page === 'submissions' && ui.submissionId != null) {
    const id = ui.submissionId
    return answers(() => commands.getSubmission(id))
  }
  if (ui.page === 'notes' && ui.noteRow) {
    const { notes } = await commands.listNotes()
    return notesIn(ui.noteRow).every(path => notes.includes(path))
  }
  if (map?.paper) return hasPaper(map.paper.id)
  const centre = graph?.centre ? pathOf(graph.centre) : null
  if (centre !== null)
    return (await commands.listNotes()).notes.includes(centre)
  if (library) {
    const id = openPaper(place, client)
    return id === null || hasPaper(id)
  }
  return true
}

/** The place without a task that was deleted since. */
export async function withoutGoneTask(place: Place): Promise<Place> {
  const id = place.ui.selectedTaskId
  if (id === null || (await answers(() => commands.getTask(id)))) return place
  const ui = { ...place.ui, selectedTaskId: null, rightSidebarVisible: false }
  return { ...place, ui }
}
