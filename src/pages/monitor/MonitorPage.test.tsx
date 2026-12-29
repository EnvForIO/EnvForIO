import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  commands,
  type CardRequest,
  type GpuSample,
  type JobRecord,
  type Sample,
} from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { MonitorPage } from './MonitorPage'

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      listMachines: ok([{ kind: 'ssh', host: 'lab' }]),
      listMyNames: ok([]),
      setMyName: ok(['root']),
      listAlertMachines: ok([]),
      setMachineAlerts: ok([{ kind: 'ssh', host: 'lab' }]),
      listRunningJobs: ok([]),
      listEndedJobs: vi.fn(),
      listPastJobs: vi.fn(),
      listLinkingNotes: ok([]),
      listJobMentions: ok([]),
      listJobIdeas: ok([{ id: 9, title: 'EMA teacher' }]),
      changeJob: ok(null),
      noteJob: ok(null),
      dismissEndedJobs: ok([]),
      getCardRequest: vi.fn(),
      askForCards: vi.fn(),
      endCardRequest: ok(null),
      getToday: vi.fn().mockResolvedValue('2026-12-27'),
      monitorWatch: vi.fn().mockResolvedValue(null),
      monitorRetry: vi.fn().mockResolvedValue(null),
      monitorLatest: vi.fn().mockResolvedValue([]),
      monitorInfo: vi.fn().mockResolvedValue(null),
    },
  }
})

// Rust's side of the window: whether it is shown, and its focus event.
const win = vi.hoisted(() => ({
  visible: true as boolean | Error,
  minimized: false,
  onFocus: vi.fn<() => void>(),
  onResize: vi.fn<() => void>(),
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    isVisible: () =>
      win.visible instanceof Error
        ? Promise.reject(win.visible)
        : Promise.resolve(win.visible),
    isMinimized: () => Promise.resolve(win.minimized),
    onResized: (handler: () => void) => {
      win.onResize.mockImplementation(handler)
      return Promise.resolve(() => undefined)
    },
    onFocusChanged: (handler: () => void) => {
      win.onFocus.mockImplementation(handler)
      return Promise.resolve(() => undefined)
    },
  }),
}))

const old: JobRecord = {
  id: 4,
  target: { kind: 'ssh', host: 'lab' },
  pid: 40,
  name: 'old.py',
  gpus: [3],
  startedAt: 0,
  lastSeenAt: 3_600_000,
  endedAt: 3_660_000,
  date: '1970-01-01',
  aim: '',
  result: '',
  outcome: null,
  link: '',
  idea: null,
  suggestedIdea: null,
  short: null,
  code: null,
  commitBefore: null,
}

const gpu = (index: number, user: string | null, mine = false) =>
  ({
    index,
    uuid: `GPU-${index}`,
    name: 'NVIDIA A100',
    usage: user ? 90 : 0,
    memoryUsed: 0,
    memoryTotal: 1024 ** 3,
    temperature: 40,
    processes: user
      ? [
          {
            pid: index + 1,
            user,
            gpuMemory: 1024 ** 2,
            runningSecs: 60,
            mine,
            name: mine ? 'train.py' : '',
            job: mine ? 1 : 0,
          },
        ]
      : [],
  }) as unknown as GpuSample

const sample = (atMs: number) =>
  ({
    atMs,
    cpu: { usage: 1, cores: [], frequencyMhz: 0 },
    memory: { used: 0, total: 1, swapUsed: 0, swapTotal: 0 },
    gpus: [gpu(0, 'me', true), gpu(1, 'root'), gpu(2, null)],
    disk: { read: 0, written: 0 },
    drives: [],
    error: null,
  }) as Sample

const none = { status: 'ok' as const, data: null }
const lab = { kind: 'ssh' as const, host: 'lab' }
const waiting: CardRequest = {
  wish: { count: 2, memoryGb: null, servers: [] },
  until: Date.now() + 1000,
  found: null,
  expired: false,
}

const show = (atMs: number) =>
  useMonitorStore.setState({
    history: { 'ssh:lab': [sample(atMs)] },
    errors: {},
    lastSeen: {},
  })

describe('MonitorPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    useJobStore.setState(useJobStore.getInitialState())
    const jobs = { status: 'ok' as const, data: [old] }
    vi.mocked(commands.listEndedJobs).mockResolvedValue(jobs)
    vi.mocked(commands.getCardRequest).mockResolvedValue(none)
    vi.mocked(commands.askForCards).mockImplementation((wish, found) =>
      Promise.resolve({ status: 'ok', data: { ...waiting, wish, found } })
    )
    vi.mocked(commands.listPastJobs).mockResolvedValue(jobs)
    vi.mocked(commands.listRunningJobs).mockResolvedValue({
      status: 'ok',
      data: [],
    })
    show(Date.now())
  })

  it('opens on Jobs and remembers the other view', async () => {
    const { unmount } = render(<MonitorPage />)
    expect(await screen.findByText('train.py')).toBeInTheDocument()
    expect(screen.getByText('A100, 1.0 GB free')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Machines' }))
    expect(screen.getByText('Busy')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Monitor'
    )
    unmount()
    render(<MonitorPage />)
    expect(await screen.findByRole('radio', { name: 'Machines' })).toBeChecked()
  })

  it('comes back from a machine to the view it was opened from', async () => {
    render(<MonitorPage />)
    fireEvent.click(await screen.findByText('train.py'))
    fireEvent.click(screen.getByRole('button', { name: 'Monitor' }))
    expect(screen.getByRole('radio', { name: 'Runs' })).toBeChecked()
  })

  it('does not call a card free on an old reading', async () => {
    show(Date.now() - 60_000)
    render(<MonitorPage />)
    expect(await screen.findByText('Connecting')).toBeInTheDocument()
    expect(screen.queryByText('No GPU is free.')).not.toBeInTheDocument()
    expect(screen.getByText('Reading 1 machine…')).toBeInTheDocument()
    expect(
      screen.getAllByText('Reading your machines…').length
    ).toBeGreaterThan(1)
    expect(screen.getByText(/^Last seen /)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Machines' }))
    expect(
      screen.queryByText('Nothing needs attention')
    ).not.toBeInTheDocument()
    expect(screen.getByText('Reading 1 machine…')).toBeInTheDocument()
  })

  it('says once why no machine answers, and tries again', async () => {
    useMonitorStore.setState({
      history: {},
      errors: { 'ssh:lab': 'ssh: Could not resolve hostname lab' },
      lastSeen: { 'ssh:lab': new Date(2025, 11, 27, 14, 5).getTime() },
      failedAt: { 'ssh:lab': 1 },
    })
    render(<MonitorPage />)
    expect(await screen.findByText('No machine answers')).toBeInTheDocument()
    expect(screen.getByText(/^Name not found\./)).toBeInTheDocument()
    expect(
      screen.getByText('Last seen Dec 27, 2025, 14:05')
    ).toBeInTheDocument()
    expect(screen.queryByText('Free now')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(commands.monitorRetry).toHaveBeenCalled()
    expect(await screen.findByText('Trying…')).toBeDisabled()
    // It has failed once more since.
    act(() =>
      useMonitorStore.setState({ failedAt: { 'ssh:lab': Date.now() + 1000 } })
    )
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
  })

  it('does not say that nobody uses the GPU of this PC', async () => {
    vi.mocked(commands.listMachines).mockResolvedValueOnce({
      status: 'ok',
      data: [{ kind: 'local' }],
    })
    useMonitorStore.setState({ history: { local: [sample(Date.now())] } })
    render(<MonitorPage />)
    expect(await screen.findAllByText(/^Not known: this PC/)).not.toHaveLength(
      0
    )
    expect(screen.queryByText(/^Nobody has a program/)).not.toBeInTheDocument()
  })

  it('says what it is for when there is no machine', async () => {
    vi.mocked(commands.listMachines).mockResolvedValueOnce({
      status: 'ok',
      data: [],
    })
    render(<MonitorPage />)
    expect(
      await screen.findByRole('button', { name: 'Add machine' })
    ).toBeInTheDocument()
    expect(screen.queryByText(/No GPU|online|normal/)).not.toBeInTheDocument()
    // What ran on machines taken away since is still there.
    fireEvent.click(await screen.findByRole('button', { name: 'Past runs' }))
    expect(await screen.findByText('old.py')).toBeInTheDocument()
  })

  it('takes another name as the user', async () => {
    render(<MonitorPage />)
    const root = await screen.findByRole('button', { name: /^root/ })
    fireEvent.click(root)
    expect(root).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'root is also me' }))
    await waitFor(() =>
      expect(commands.setMyName).toHaveBeenCalledWith('root', true)
    )
    expect(await screen.findByText('root, PID 2')).toBeInTheDocument()
  })

  it('switches alerts on for a machine', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(await screen.findByRole('button', { name: 'Alerts off' }))
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'lab' }))
    expect(commands.setMachineAlerts).toHaveBeenCalledWith(
      { kind: 'ssh', host: 'lab' },
      true
    )
    expect(await screen.findByText('Alerts on for 1 machine')).toBeVisible()
  })

  it('asks to be told of free GPUs, and takes it back', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(
      await screen.findByRole('button', { name: 'Tell me when GPUs are free' })
    )
    const count = screen.getByLabelText('How many GPUs')
    expect(screen.getByText(/^GPU 2 on lab is free right now/)).toBeVisible()
    await user.clear(count)
    expect(screen.getByRole('button', { name: 'Tell me' })).toBeDisabled()
    await user.type(count, '2')
    expect(screen.getByText(/Nothing is reserved/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Tell me' }))
    expect(commands.askForCards).toHaveBeenCalledWith(waiting.wish, null)

    expect(await screen.findByText('Waiting for 2 GPUs')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Tell me when GPUs are free' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByLabelText('How many GPUs')).toHaveValue(2)
    // Said the first time only.
    expect(screen.queryByText(/Nothing is reserved/)).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByText('Waiting for 2 GPUs')).not.toBeInTheDocument()
    )
  })

  it('does not wait for what is free already', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(
      await screen.findByRole('button', { name: 'Tell me when GPUs are free' })
    )
    await user.click(screen.getByRole('button', { name: 'Show me' }))
    expect(await screen.findByText('GPU 2 on lab is free')).toBeVisible()
    expect(commands.askForCards).toHaveBeenCalledWith(
      { ...waiting.wish, count: 1 },
      expect.objectContaining({ server: lab })
    )
  })

  it('leads from the notification to the GPUs found', async () => {
    const card = { index: 1, name: 'NVIDIA A100', memoryFree: 1 }
    vi.mocked(commands.getCardRequest).mockResolvedValue({
      status: 'ok',
      data: { ...waiting, found: { server: lab, cards: [card], at: 0 } },
    })
    Element.prototype.scrollIntoView = vi.fn()
    localStorage.setItem('monitor-view', 'machines')
    render(<MonitorPage />)
    await screen.findByRole('heading', { name: 'Monitor' })
    act(() => useJobStore.getState().showCards())
    // Found, and in use by now.
    expect(await screen.findByText(/^GPU 1 on lab was free/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Wait again' })).toBeVisible()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('keeps an ended job until it is cleared', async () => {
    render(<MonitorPage />)
    expect(await screen.findByText('1h 01m')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Clear old\.py/ }))
    await waitFor(() =>
      expect(screen.queryByText(/^old\.py/)).not.toBeInTheDocument()
    )
    expect(commands.dismissEndedJobs).toHaveBeenCalledWith([4])
  })

  it('keeps the answer to an ended job and clears it', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.click(screen.getByRole('button', { name: 'Worked' }))
    expect(commands.changeJob).toHaveBeenCalledWith(4, { outcome: 'Worked' })
    expect(line).toHaveFocus() // Enter still finishes
    await user.type(line, 'EMA helps{Enter}')
    await waitFor(() =>
      expect(commands.dismissEndedJobs).toHaveBeenCalledWith([4])
    )
    expect(commands.changeJob).toHaveBeenCalledWith(4, { result: 'EMA helps' })
    expect(screen.queryByText(/^old\.py/)).not.toBeInTheDocument()
  })

  it('does not take Enter on an empty line for an answer', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.type(line, '{Enter}')
    expect(commands.dismissEndedJobs).not.toHaveBeenCalled()
  })

  it('keeps the answer when it could not be saved', async () => {
    vi.mocked(commands.changeJob).mockRejectedValueOnce(new Error('locked'))
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.type(line, 'EMA helps{Enter}')
    await waitFor(() => expect(commands.changeJob).toHaveBeenCalledOnce())
    expect(commands.dismissEndedJobs).not.toHaveBeenCalled()
    fireEvent.blur(line)
    await waitFor(() => expect(commands.changeJob).toHaveBeenCalledTimes(2))
    expect(line).toHaveValue('EMA helps')
  })

  it('connects an ended job to an idea', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(
      await screen.findByRole('button', { name: 'Add to an idea' })
    )
    await user.click(await screen.findByText('EMA teacher'))
    expect(commands.changeJob).toHaveBeenCalledWith(4, { idea: 9 })
  })

  it('takes what a running job is to test, also when it ends meanwhile', async () => {
    vi.mocked(commands.listAlertMachines).mockResolvedValueOnce({
      status: 'ok',
      data: [{ kind: 'ssh', host: 'lab' }],
    })
    vi.mocked(commands.listRunningJobs).mockResolvedValue({
      status: 'ok',
      data: [{ ...old, id: 5, pid: 1, lastSeenAt: Date.now(), endedAt: null }],
    })
    const user = userEvent.setup()
    render(<MonitorPage />)
    await waitFor(() => expect(commands.listRunningJobs).toHaveBeenCalled())
    const [add] = await screen.findAllByRole('button', { name: 'Add a title' })
    await user.click(add as HTMLElement)
    await user.type(
      screen.getByPlaceholderText('What is it testing?'),
      'lr 3e-4'
    )
    act(() => useMonitorStore.setState({ history: {} }))
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(5, { aim: 'lr 3e-4' })
    )
  })

  it('takes it on a server without alerts too, and shows it as the title', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    const [add] = await screen.findAllByRole('button', { name: 'Add a title' })
    await user.click(add as HTMLElement) // the running one; the ended follows
    await user.type(
      screen.getByPlaceholderText('What is it testing?'),
      'seed 3{Enter}'
    )
    const job = { target: { kind: 'ssh', host: 'lab' }, name: 'train.py' }
    await waitFor(() =>
      expect(commands.noteJob).toHaveBeenCalledWith(
        expect.objectContaining({ ...job, pids: [1, 1] }),
        'seed 3'
      )
    )
    expect(commands.setMachineAlerts).not.toHaveBeenCalled()
  })

  it('calls a running job by what it is testing', async () => {
    const running = { ...old, id: 5, pid: 1, aim: 'seed 3', endedAt: null }
    vi.mocked(commands.listRunningJobs).mockResolvedValue({
      status: 'ok',
      data: [{ ...running, lastSeenAt: Date.now() }],
    })
    const user = userEvent.setup()
    render(<MonitorPage />)
    expect(await screen.findByText('seed 3')).toBeInTheDocument()
    expect(screen.getByText('train.py on lab, GPU 0')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change the title' }))
    await user.type(
      screen.getByPlaceholderText('What is it testing?'),
      '1{Enter}'
    )
    expect(commands.changeJob).toHaveBeenCalledWith(5, { aim: 'seed 31' })
  })

  it('says which code a run was started from, and marks a new commit', async () => {
    const run: JobRecord = {
      ...old,
      commitBefore: 'b'.repeat(40),
      code: {
        folder: '/home/me/seg',
        commit: '9f3c2ab'.padEnd(40, '0'),
        branch: 'main',
        changed: 3,
        readAt: 0,
      },
    }
    const jobs = { status: 'ok' as const, data: [run] }
    vi.mocked(commands.listEndedJobs).mockResolvedValue(jobs)
    vi.mocked(commands.listPastJobs).mockResolvedValue(jobs)
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = '9f3c2ab on main, 3 files changed'
    await user.click(await screen.findByRole('button', { name: line }))
    expect(screen.getByText('/home/me/seg')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Past runs' }))
    const news = await screen.findByText('Commit changed to 9f3c2ab')
    await user.click(news)
    expect(news).not.toBeInTheDocument() // said in full below
    expect(screen.getByRole('button', { name: line })).toBeInTheDocument()
  })

  it('offers alerts once, and not again after "Not now"', async () => {
    const { unmount } = render(<MonitorPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(/^Get a notification/)).not.toBeInTheDocument()
    unmount()
    render(<MonitorPage />)
    await screen.findByText('train.py')
    expect(await screen.findByText('Alerts off')).toBeInTheDocument()
    expect(screen.queryByText(/^Get a notification/)).not.toBeInTheDocument()
    expect(commands.setMachineAlerts).not.toHaveBeenCalled()
  })

  it('offers alerts for a running job where they are off', async () => {
    render(<MonitorPage />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Turn on alerts' })
    )
    await waitFor(() =>
      expect(commands.setMachineAlerts).toHaveBeenCalledWith(
        { kind: 'ssh', host: 'lab' },
        true
      )
    )
  })

  it('goes to the line of the job a notification was about', async () => {
    localStorage.setItem('monitor-view', 'machines')
    useJobStore.setState({ landOn: 4 })
    render(<MonitorPage />)
    await waitFor(() =>
      expect(screen.getByPlaceholderText('What did it show?')).toHaveFocus()
    )
    expect(useJobStore.getState().landOn).toBeNull()
  })

  it('shows the run a link leads to, open and in view', async () => {
    const seen = vi.fn() // jsdom has none
    Element.prototype.scrollIntoView = seen
    localStorage.setItem('monitor-view', 'machines')
    vi.mocked(commands.listJobMentions).mockResolvedValueOnce({
      status: 'ok',
      data: [
        {
          place: 'Idea',
          id: 1,
          projectId: null,
          title: 'Small organs',
          sentences: [[{ text: '72.9', hit: true }]],
        },
      ],
    })
    useJobStore.getState().showRun(4)
    render(<MonitorPage />)
    const row = await screen.findByRole('button', { name: /^old\.py/ })
    expect(row).toHaveAttribute('aria-expanded', 'true')
    expect(seen).toHaveBeenCalledOnce()
    expect(await screen.findByText('Linked from')).toBeInTheDocument()
    expect(screen.getByText('Small organs')).toBeInTheDocument()
  })

  describe('with an idea suggested', () => {
    beforeEach(() => {
      const idea = { id: 9, title: 'EMA teacher' }
      vi.mocked(commands.listEndedJobs).mockResolvedValue({
        status: 'ok',
        data: [{ ...old, suggestedIdea: idea }],
      })
    })

    it('connects it with the answer, and says so', async () => {
      const user = userEvent.setup()
      render(<MonitorPage />)
      expect(
        await screen.findByText(
          'Suggested idea: EMA teacher, as for the last run'
        )
      ).toBeInTheDocument()
      const line = screen.getByPlaceholderText('What did it show?')
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
      await user.type(line, 'it helps')
      expect(commands.changeJob).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() =>
        expect(commands.dismissEndedJobs).toHaveBeenCalledWith([4])
      )
      expect(commands.changeJob).toHaveBeenCalledWith(4, { idea: 9 })
    })

    it('does not connect it with a draft or a clearing', async () => {
      const user = userEvent.setup()
      render(<MonitorPage />)
      const line = await screen.findByPlaceholderText('What did it show?')
      await user.type(line, 'it he')
      fireEvent.blur(line)
      await waitFor(() =>
        expect(commands.changeJob).toHaveBeenCalledWith(4, { result: 'it he' })
      )
      await user.click(screen.getByRole('button', { name: /^Clear/ }))
      expect(commands.changeJob).not.toHaveBeenCalledWith(4, { idea: 9 })
    })

    it('takes it off with one click', async () => {
      const user = userEvent.setup()
      render(<MonitorPage />)
      await user.click(
        await screen.findByRole('button', { name: 'Do not add to an idea' })
      )
      expect(commands.changeJob).toHaveBeenCalledWith(4, { idea: null })
    })
  })

  it('says that a run was unusually short', async () => {
    vi.mocked(commands.listEndedJobs).mockResolvedValue({
      status: 'ok',
      data: [{ ...old, short: { runs: 4, usualMs: 25_200_000 } }],
    })
    render(<MonitorPage />)
    expect(
      await screen.findByText('Unusually short, usually about 7h (last 4 runs)')
    ).toBeInTheDocument()
  })

  it('lists, searches and edits the past runs', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(await screen.findByRole('button', { name: 'Past runs' }))
    await user.click(await screen.findByRole('button', { name: /^old\.py/ }))
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.type(line, 'it diverged{Enter}')
    expect(commands.changeJob).toHaveBeenCalledWith(4, {
      result: 'it diverged',
    })
    await user.type(screen.getByRole('searchbox'), 'ema')
    await waitFor(() =>
      expect(commands.listPastJobs).toHaveBeenLastCalledWith(
        {
          search: 'ema',
          idea: null,
          outcome: null,
          unanswered: false,
          keep: null,
        },
        100
      )
    )
    await user.click(screen.getByRole('button', { name: 'Not answered' }))
    // The run was closed by the search: the filter is the only one left.
    await user.click(screen.getByRole('button', { name: 'Failed' }))
    await waitFor(() =>
      expect(commands.listPastJobs).toHaveBeenLastCalledWith(
        {
          search: 'ema',
          idea: null,
          outcome: 'Failed',
          unanswered: false,
          keep: null,
        },
        100
      )
    )
    await user.click(screen.getByRole('button', { name: 'Monitor' }))
    expect(screen.getByText('My runs')).toBeInTheDocument()
  })

  it('reads nothing while its window is hidden in the tray', async () => {
    win.visible = false
    render(<MonitorPage />)
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(false)
    )
    expect(commands.monitorWatch).not.toHaveBeenCalledWith(true)

    win.visible = true // shown from the tray, which focuses it
    win.onFocus()
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(true)
    )
  })

  it.each([
    ['is minimised', { visible: true, minimized: true }],
    ['does not say', { visible: new Error('no answer'), minimized: false }],
  ])('reads nothing while its window %s', async (_, state) => {
    Object.assign(win, state)
    vi.mocked(commands.monitorWatch).mockClear()
    render(<MonitorPage />)
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(false)
    )
    expect(commands.monitorWatch).not.toHaveBeenCalledWith(true)
    Object.assign(win, { visible: true, minimized: false })
  })

  it('reads again once restored, also without focus', async () => {
    win.minimized = true
    render(<MonitorPage />)
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(false)
    )
    win.minimized = false
    win.onResize()
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(true)
    )
  })
})
