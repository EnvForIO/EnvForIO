/**
 * What an idea's page shows and where links into it lead: results of runs
 * among the user's entries, only the latest of many, parts that are empty as
 * one word, and the offer that follows the writing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { commands } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
  within,
} from '@/test/test-utils'
import { useUIStore } from '@/store/ui-store'
import { IdeaDetail } from './IdeaDetail'

waitForToastsToClose()

const run = (id: number, more: object) => ({
  id,
  target: { kind: 'ssh', host: 'lab' },
  name: 'train.py',
  gpus: [0, 1],
  startedAt: 0,
  lastSeenAt: 3_600_000,
  endedAt: 3_660_000,
  date: '2026-12-24',
  aim: '',
  result: '',
  outcome: null,
  link: '',
  idea: { id: 7, title: 'EMA' },
  suggestedIdea: null,
  short: null,
  ...more,
})

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  const idea = {
    id: 7,
    title: 'EMA',
    description: '',
    status: 'Writing',
    priority: 0,
    venue: '',
    deadline: null,
    projectId: null,
    tags: [],
    stepCount: 2,
    stepsDone: 1,
    currentStep: 'Writing',
    stepAt: 2,
  }
  return {
    ...real,
    commands: {
      getToday: vi.fn().mockResolvedValue('2026-12-28'),
      getIdea: ok(idea),
      updateIdea: ok(idea),
      getIdeaNotes: ok(''),
      getProjectHealth: ok([]),
      getIdeaCounts: ok({ byTag: [], byStatus: [] }),
      listTags: ok([]),
      listProjects: ok([]),
      listConferences: ok({ conferences: [] }),
      listIdeaLogs: vi.fn(),
      listIdeaJobs: vi.fn(),
      listRunningJobs: vi.fn(),
      listPastJobs: ok([]),
      listIdeaProblems: ok([]),
      listIdeaTodos: ok([]),
      listIdeaPapers: ok([]),
      listIdeaLinks: ok([]),
      listLinkingNotes: ok([]),
      listIdeaSteps: ok([
        { id: 1, ideaId: 7, title: 'Hypothesis', doneOn: '2026-12-01' },
        { id: 2, ideaId: 7, title: 'Writing', doneOn: null },
      ]),
      setIdeaStepDone: ok([]),
      changeJob: ok(null),
      dismissEndedJobs: ok([]),
      addTask: ok({ id: 1 }),
      addIdeaLog: ok(null),
      addIdeaLink: ok(null),
      linkPaper: ok(null),
      unlinkPaper: ok(null),
    },
  }
})

const give =
  (name: 'listIdeaLogs' | 'listIdeaJobs' | 'listRunningJobs') =>
  (data: unknown[]) =>
    vi
      .mocked(commands[name] as () => Promise<unknown>)
      .mockResolvedValue({ status: 'ok', data })

const show = async () => {
  render(
    <>
      <IdeaDetail id={7} onDeleted={vi.fn()} />
      <Toaster />
    </>
  )
  await screen.findByRole('textbox', { name: 'Title' })
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.clearAllMocks()
  useUIStore.setState({ ideaSection: null })
  give('listIdeaLogs')([])
  give('listIdeaJobs')([])
  give('listRunningJobs')([])
})

describe('Results', () => {
  it('has runs and entries by date, running ones first', async () => {
    give('listIdeaLogs')([
      { id: 2, ideaId: 7, date: '2026-12-26', text: 'wrote the loss' },
      { id: 1, ideaId: 7, date: '2026-12-20', text: 'started' },
    ])
    give('listIdeaJobs')([
      run(4, { result: 'EMA helps', outcome: 'Worked', aim: 'EMA 0.999' }),
      run(5, { outcome: 'Failed', date: '2026-12-23' }),
      run(6, { aim: 'No warm-up', date: '2026-12-22' }),
    ])
    give('listRunningJobs')([
      run(9, {
        aim: 'Three seeds',
        endedAt: null,
        idea: null,
        suggestedIdea: { id: 7, title: 'EMA' },
      }),
      run(10, { aim: 'Of another idea', idea: { id: 8, title: 'x' } }),
    ])
    await show()
    const order = [
      'Three seeds',
      'wrote the loss',
      'EMA helps',
      /^train.py, started/,
      'No warm-up',
      'started',
    ].map(text => screen.getByText(text))
    order.reduce((above, below) => {
      const follows = Node.DOCUMENT_POSITION_FOLLOWING
      expect(above.compareDocumentPosition(below) & follows).toBeTruthy()
      return below
    })
    expect(screen.getByText('Worked. EMA 0.999')).toBeVisible()
    expect(screen.getByText('1 of 2 worked')).toBeVisible()
    expect(screen.getByText('What did it show?')).toBeVisible()
    expect(screen.queryByText('Of another idea')).toBeNull()

    fireEvent.click(button('Add'))
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(9, { idea: 7 })
    )
    const [, worked] = screen.getAllByLabelText('Remove from this idea')
    if (worked) fireEvent.click(worked)
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(4, { idea: null })
    )
  })

  it('is changed where it is read, until a click elsewhere', async () => {
    give('listIdeaJobs')([run(4, { result: 'EMA helps', outcome: 'Worked' })])
    await show()
    fireEvent.click(button('EMA helps'))
    const field = screen.getByRole('textbox', { name: /^What did .* show/ })
    expect(field).toHaveValue('EMA helps')
    expect(screen.queryByRole('button', { name: 'EMA helps' })).toBeNull()
    await act(() => new Promise(done => setTimeout(done)))
    fireEvent.change(field, { target: { value: 'EMA helps a lot' } })
    fireEvent.click(document.body)
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(4, {
        result: 'EMA helps a lot',
      })
    )
    expect(button('EMA helps')).toBeVisible()
  })

  it('folds all but the latest few', async () => {
    const many = Array.from({ length: 17 }, (_, i) =>
      run(i + 1, { result: `result ${i + 1}` })
    )
    give('listIdeaJobs')(many)
    await show()
    expect(screen.queryByText('result 6')).toBeNull()
    fireEvent.click(button('12 older'))
    expect(screen.getByText('result 17')).toBeVisible()
    fireEvent.click(button('Show less'))
    expect(screen.queryByText('result 6')).toBeNull()
  })

  it('takes an entry, or a run that is connected to nothing', async () => {
    vi.mocked(commands.listPastJobs).mockResolvedValue({
      status: 'ok',
      data: [run(3, { idea: null, aim: 'Loose one' }), run(4, {})],
    } as never)
    await show()
    fireEvent.click(button('Result'))
    const line = screen.getByRole('combobox', { name: /Or pick a run/ })
    expect(line).toHaveFocus()
    fireEvent.change(line, { target: { value: 'It converged' } })
    fireEvent.keyDown(line, { key: 'Enter' })
    await waitFor(() =>
      expect(commands.addIdeaLog).toHaveBeenCalledWith(7, 'It converged')
    )
    fireEvent.click(await screen.findByRole('option', { name: /Loose one/ }))
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(3, { idea: 7 })
    )
  })
})

it('adds a task with its day and estimate, and a link by its address', async () => {
  await show()
  fireEvent.click(button('Task'))
  const todo = screen.getByRole('textbox', { name: /Add a task/ })
  fireEvent.change(todo, { target: { value: 'plot weights due fri 2h' } })
  fireEvent.keyDown(todo, { key: 'Enter' })
  await waitFor(() =>
    expect(commands.addTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'plot weights',
        ideaId: 7,
        dueDate: '2027-01-01',
        estimate: '2h',
      })
    )
  )
  fireEvent.click(button('Link'))
  const link = screen.getByRole('textbox', { name: /Paste a link/ })
  fireEvent.change(link, { target: { value: 'https://github.com/me/x' } })
  fireEvent.keyDown(link, { key: 'Enter' })
  await waitFor(() =>
    expect(commands.addIdeaLink).toHaveBeenCalledWith(
      7,
      'GitHub',
      'https://github.com/me/x'
    )
  )
})

it('takes a paper out, and Undo puts it back as it was', async () => {
  const paper = {
    id: 3,
    title: 'FixMatch',
    status: null,
    notes: '# x\n\nOne *cut*',
  }
  const papers = [{ paper, relation: 'Baseline', note: 'to beat' }]
  vi.mocked(commands.listIdeaPapers)
    .mockResolvedValue({ status: 'ok', data: [] })
    .mockResolvedValueOnce({ status: 'ok', data: papers } as never)
  await show()
  expect(screen.getByText('One *cut*')).toBeVisible()
  fireEvent.click(button('Remove from this idea'))
  const toast = (await screen.findByText(/^Removed "FixMatch"/)).closest('li')
  if (toast) fireEvent.click(within(toast).getByText('Undo'))
  await waitFor(() =>
    expect(commands.linkPaper).toHaveBeenCalledWith(7, 3, 'Baseline', 'to beat')
  )
  expect(screen.queryByText('FixMatch')).toBeNull() // the row was gone
})

it('closes a line that is left empty', async () => {
  await show()
  fireEvent.click(button('Open question'))
  const line = screen.getByRole('textbox', { name: /not know yet/ })
  act(() => line.blur())
  await waitFor(() => expect(button('Open question')).toBeVisible())
  expect(screen.queryByRole('heading', { name: 'Open questions' })).toBeNull()
})

it('unfolds the steps, and offers the next status after the writing', async () => {
  await show()
  expect(screen.queryByRole('checkbox')).toBeNull()
  fireEvent.click(button('Step 2 of 2: Writing'))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Writing' }))
  fireEvent.click(await screen.findByRole('button', { name: /Submitted/ }))
  await waitFor(() =>
    expect(commands.updateIdea).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ status: 'Submitted' })
    )
  )
})

it('goes to the part a link asks for, also one with nothing in it', async () => {
  useUIStore.getState().openIdea(7, 'todos')
  await show()
  expect(
    await screen.findByRole('textbox', { name: /Add a task/ })
  ).toBeVisible()
  expect(useUIStore.getState().ideaSection).toBeNull() // once
  act(() => useUIStore.getState().setIdeas({ ideaSection: 'progress' }))
  expect(screen.getByRole('checkbox', { name: 'Hypothesis' })).toBeVisible()
})
