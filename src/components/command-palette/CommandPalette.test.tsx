import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { initializeCommandSystem } from '@/lib/commands'
import { commands, type Project } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useUIStore } from '@/store/ui-store'
import { CommandPalette } from './CommandPalette'

vi.mock('@/api/projects', () => {
  const data = [
    { id: 3, name: 'Thesis: chapter 2', isArchived: false },
    { id: 4, name: 'Old thesis', isArchived: true },
    { id: 5, name: 'Overview talk', isArchived: false },
  ] as Project[]
  return { useProjects: () => ({ data }) }
})
Element.prototype.scrollIntoView = vi.fn() // not in jsdom, used by cmdk

vi.mock('@/lib/tauri-bindings', async original => {
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  const real = await original<typeof Bindings>()
  return {
    ...real,
    commands: {
      ...real.commands,
      listPapers: ok([
        {
          id: 8,
          title: 'Sparse transformers',
          authors: ['Rewon Child', 'Scott Gray', 'Alec Radford'],
          year: 2019,
          venue: '',
          createdAt: '2026-01-01',
        },
      ]),
      listLibrary: ok([]),
      listIdeas: ok([
        {
          id: 6,
          title: 'Sparse heads',
          status: 'Writing',
          tags: [],
          description: '',
        },
      ]),
      listItems: ok([
        {
          id: 1,
          title: 'Read on heads',
          note: '',
          projectId: 3,
          doneAt: '2026-01-02',
        },
        {
          id: 2,
          title: 'Plot heads',
          note: '',
          projectId: 3,
          doneAt: null,
          dueDate: '2026-03-04',
        },
      ]),
      listPastJobs: vi.fn((filter: { search: string }) =>
        Promise.resolve({
          status: 'ok',
          data: !filter.search.startsWith('dice')
            ? []
            : [
                {
                  id: 4,
                  name: 'train.py',
                  aim: 'Zeta sweep',
                  result: 'Dice 72.9',
                  date: '2026-01-03',
                  startedAt: 0,
                },
              ],
        })
      ),
      findSentences: ok({
        highlighted: { total: 0, best: [] },
        wrote: { total: 0, best: [] },
        papers: { total: 0, best: [] },
        butOne: false,
        papersReadAt: null,
      }),
      zoteroStatus: ok({ state: 'NotConnected', readAt: null }),
      searchNotes: vi.fn().mockResolvedValue({ hits: [], total: 0 }),
      getRunningTimer: ok({ taskId: 2, title: 'Plot heads' }),
      stopTimer: ok(null),
      getToday: vi.fn().mockResolvedValue('2026-01-05'),
      addTask: ok({ id: 30 }),
    },
  }
})

beforeEach(() => {
  initializeCommandSystem()
  useUIStore.getState().selectView('MyDay')
  useUIStore.getState().setCommandPaletteOpen(false)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CommandPalette />
    </QueryClientProvider>
  )
})

const search = async (text: string) => {
  const user = userEvent.setup()
  await user.keyboard('{Control>}k{/Control}')
  await user.type(await screen.findByRole('combobox'), text)
  return user
}

/** All rows but the two that add what was typed. */
const found = () =>
  screen
    .getAllByRole('option')
    .map(o => o.textContent)
    .slice(0, -2)

it('opens a page by name', async () => {
  const user = await search('monitor')
  await user.keyboard('{Enter}')
  expect(useUIStore.getState()).toMatchObject({
    page: 'monitor',
    commandPaletteOpen: false,
  })
})

it('finds every Research tab under "research"', async () => {
  await search('research')
  expect(found()).toEqual([
    'ResearchOverview',
    'IdeasResearch',
    'LibraryResearch',
    'SubmissionsResearch',
  ])
})

it('opens an open project by its name, and leaves archived ones out', async () => {
  const user = await search('thesis')
  expect(found()[0]).toBe('Thesis: chapter 2Project')
  expect(screen.queryByText('Old thesis')).not.toBeInTheDocument()
  expect(screen.getAllByText('Thesis: chapter 2')).not.toHaveLength(0)
  await user.keyboard('{Enter}')
  expect(useUIStore.getState().selectedProjectId).toBe(3)
})

it('matches every word, in any order', async () => {
  await search('research  library')
  expect(found()).toEqual(['LibraryResearch'])
})

it('puts the best match first, whatever its group', async () => {
  // A project's name beats a page that only mentions the word beside its name.
  await search('overview')
  expect(found()).toEqual(['Overview talkProject', 'ResearchOverview'])
})

it('finds papers, ideas and tasks, each with what tells it apart', async () => {
  const user = await search('child sparse')
  await screen.findAllByText('Child et al., 2019') // the row and its preview
  expect(found()).toEqual(['Sparse transformersChild et al., 2019'])
  await user.keyboard('{Enter}')
  expect(useUIStore.getState()).toMatchObject({
    page: 'papers',
    focusPaperId: 8,
  })
})

it('opens a task in its project, and lists finished ones last', async () => {
  const user = await search('heads')
  await screen.findAllByText(/^Plot/)
  const rows = found()
  expect(rows[0]).toBe('Sparse headsWriting')
  expect(rows[1]).toMatch(/^Plot headsThesis: chapter 2, .*Mar 4/)
  expect(rows[2]).toBe('Read on headsThesis: chapter 2, Done')
  await user.keyboard('{ArrowDown}{Enter}')
  expect(useUIStore.getState()).toMatchObject({
    selectedProjectId: 3,
    selectedTaskId: 2,
  })
})

it('adds what was typed as a task or an idea, in the last rows', async () => {
  const user = await search('Call Ada')
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([
    expect.stringMatching(/^Add task "Call Ada"My Day/),
    'Add idea "Call Ada"Ideas',
  ])
  await user.keyboard('{Enter}')
  await waitFor(() =>
    expect(commands.addTask).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Call Ada', view: 'MyDay' })
    )
  )
})

it('stops the running timer', async () => {
  const user = await search('stop timer')
  expect(found()).toEqual(['Stop the timer on "Plot heads"'])
  await user.keyboard('{Enter}')
  expect(commands.stopTimer).toHaveBeenCalledOnce()
})

it('finds past runs by what they showed, and opens one', async () => {
  const showRun = vi.spyOn(useJobStore.getState(), 'showRun')
  const user = await search('dice')
  await waitFor(() =>
    expect(found()).toEqual([
      expect.stringMatching(/^Zeta sweeptrain.py, Jan 3/),
    ])
  )
  expect(screen.getByText('Dice 72.9')).toBeInTheDocument()
  await user.keyboard('{Enter}')
  expect(showRun).toHaveBeenCalledWith(4)
})
