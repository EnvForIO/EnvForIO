/** Back and forward on the real stores. The rules are in `trail.test.ts`. */
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { only } from '@/lib/selection'
import { useMapStore } from '@/pages/papers/map/map-store'
import { useJobStore } from '@/store/job-store'
import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import {
  canGoBack,
  followInHistory,
  goBack,
  goForward,
  recentThings,
  startHistory,
  useHistoryStore,
} from './history'

const gone = vi.hoisted(() => new Set<unknown>())
vi.mock('@/lib/tauri-bindings', async original => {
  const get = (id: unknown) =>
    Promise.resolve(
      gone.has(id)
        ? { status: 'error', error: { type: 'NotFound', what: '', id: 0 } }
        : { status: 'ok', data: {} }
    )
  return {
    ...(await original<typeof Bindings>()),
    commands: {
      getIdea: get,
      getTask: get,
      getPaper: get,
      getZoteroItem: get,
      getSubmission: get,
      listNotes: vi.fn(),
      listProjects: () =>
        Promise.resolve({ status: 'ok', data: [{ id: 1 }, { id: 2 }] }),
    },
  }
})

const ui = useUIStore.getState
const page = () => ui().page
const choose = (id: string) =>
  useLibraryStore.setState({ chosen: only(id), onMap: false })
/** The user does something, then looks at it for a while. */
const then = async (act: () => void) => {
  act()
  await Promise.resolve()
  vi.advanceTimersByTime(5_000)
}

vi.useFakeTimers({ toFake: ['Date'] })
let stop = startHistory()
beforeEach(async () => {
  stop()
  gone.clear()
  useUIStore.setState(useUIStore.getInitialState())
  useLibraryStore.setState(useLibraryStore.getInitialState())
  useHistoryStore.setState({ steps: [], at: 0, recent: [] })
  stop = startHistory()
  await then(() => undefined)
})
afterAll(() => {
  stop()
  vi.useRealTimers()
})

it('brings back the page, the thing in it and the task beside it', async () => {
  await then(() => ui().selectProject(1))
  await then(() => ui().selectTask(9))
  await then(() => ui().openIdea(4))
  await then(() => ui().openPage('monitor'))
  await goBack()
  expect(ui()).toMatchObject({ page: 'ideas', focusIdeaId: 4 })
  await goBack()
  expect(ui()).toMatchObject({
    page: null,
    selectedProjectId: 1,
    selectedTaskId: 9,
    rightSidebarVisible: true,
  })
  await goForward()
  await goForward()
  expect(page()).toBe('monitor')
  gone.add(9)
  await Promise.all([goBack(), goBack()]) // two quick presses are two steps
  expect(ui()).toMatchObject({ selectedProjectId: 1, selectedTaskId: null })
})

it('brings back the folder, the search and the paper of the Library', async () => {
  await then(() => ui().openPage('papers'))
  await then(() => useLibraryStore.getState().setView({ kind: 'own' }))
  await then(() => {
    useLibraryStore.setState({ typed: 'roots' })
    choose('AAAA1111')
  })
  await then(() => useMapStore.getState().open({ id: 'AAAA1111', title: 'A' }))
  await then(() => useMapStore.getState().open({ id: 'BBBB1111', title: 'B' }))
  await then(() => useLibraryStore.getState().openItem('BBBB1111'))
  await goBack()
  expect(useMapStore.getState().paper?.id).toBe('BBBB1111')
  await goBack()
  expect(useMapStore.getState().paper?.id).toBe('AAAA1111')
  await goBack()
  expect(useLibraryStore.getState()).toMatchObject({
    focusItemKey: null,
    view: { kind: 'own' },
    typed: 'roots',
    chosen: { ids: ['AAAA1111'] },
    reveal: 'AAAA1111',
  })
})

it('goes back from a machine to all of them, then out of the Monitor', async () => {
  const job = useJobStore.getState
  await then(() => ui().openPage('stats'))
  await then(() => job().showMonitor())
  await then(() => job().setOpenMachine('ssh:lab'))
  await then(() => job().showPast())
  await goBack()
  expect(job()).toMatchObject({ openMachine: 'ssh:lab', pastOpen: false })
  await goBack()
  expect(job().openMachine).toBeNull()
  expect(page()).toBe('monitor')
  await goBack()
  expect(page()).toBe('stats')
})

it('goes back from the page of a paper to all submissions', async () => {
  await then(() => ui().openPage('stats'))
  await then(() => ui().openSubmission(null))
  await then(() => ui().openSubmission(3))
  await then(() => ui().openSubmission(4))
  gone.add(3)
  await goBack()
  expect(ui()).toMatchObject({ page: 'submissions', submissionId: null })
  await goBack()
  expect(page()).toBe('stats')
  await goForward()
  await goForward()
  expect(ui().submissionId).toBe(4)
})

it('skips deleted things of every kind', async () => {
  vi.mocked(commands.listNotes).mockResolvedValue({
    folders: [],
    notes: ['New/b.md'],
  })
  await then(() => ui().openNote('a.md'))
  await then(() => ui().openNote('Old/b.md'))
  await then(() => ui().openIdea(4))
  await then(() => ui().openPaper(5))
  await then(() => ui().selectProject(3))
  await then(() => ui().openPage('stats'))
  gone.add(4).add(5)
  followInHistory('Old', 'New')
  await goBack()
  expect(ui()).toMatchObject({ page: 'notes', notePath: 'New/b.md' })
  await goBack()
  expect(ui()).toMatchObject({ page: null, selectedView: 'MyDay' })
  expect(canGoBack(useHistoryStore.getState())).toBe(false)
})

it('knows what was opened last, but not what shows now', async () => {
  await then(() => ui().selectProject(1))
  await then(() => ui().selectTask(9))
  await then(() => ui().selectTask(null))
  await then(() => ui().openNote('Old/b.md'))
  await then(() => ui().openPage('stats'))
  await then(() => ui().openIdea(4))
  followInHistory('Old', 'New')
  expect(recentThings()).toEqual([
    { kind: 'note', id: 'New/b.md' },
    { kind: 'task', id: 9 },
    { kind: 'project', id: 1 },
  ])
})
