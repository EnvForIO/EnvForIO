import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { commands, type GpuSample, type Sample } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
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
      listEndedJobs: ok([
        {
          id: 4,
          target: { kind: 'ssh', host: 'lab' },
          name: 'old.py',
          gpus: [3],
          startedAt: 0,
          lastSeenAt: 3_600_000,
          endedAt: 3_660_000,
        },
      ]),
      dismissEndedJobs: ok([]),
      monitorWatch: vi.fn().mockResolvedValue(null),
      monitorLatest: vi.fn().mockResolvedValue([]),
      monitorInfo: vi.fn().mockResolvedValue(null),
    },
  }
})

// Rust's side of the window: whether it is shown, and its focus event.
const win = vi.hoisted(() => ({
  visible: true,
  onFocus: vi.fn<() => void>(),
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    isVisible: () => Promise.resolve(win.visible),
    onFocusChanged: (handler: () => void) => {
      win.onFocus.mockImplementation(handler)
      return Promise.resolve(() => undefined)
    },
  }),
}))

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

const show = (atMs: number) =>
  useMonitorStore.setState({
    history: { 'ssh:lab': [sample(atMs)] },
    errors: {},
    lastSeen: {},
  })

describe('MonitorPage', () => {
  beforeEach(() => {
    localStorage.clear()
    show(Date.now())
  })

  it('opens on Jobs and remembers the other view', async () => {
    const { unmount } = render(<MonitorPage />)
    expect(await screen.findByText('train.py')).toBeInTheDocument()
    expect(screen.getByText('A100, 1.0 GB free')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Machines' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Machines'
    )
    unmount()
    render(<MonitorPage />)
    expect(screen.getByRole('radio', { name: 'Machines' })).toBeChecked()
  })

  it('comes back from a machine to the view it was opened from', async () => {
    render(<MonitorPage />)
    fireEvent.click(await screen.findByText('train.py'))
    fireEvent.click(screen.getByRole('button', { name: 'All machines' }))
    expect(screen.getByRole('radio', { name: 'Jobs' })).toBeChecked()
  })

  it('does not call a card free on an old reading', async () => {
    show(Date.now() - 60_000)
    render(<MonitorPage />)
    expect(await screen.findByText('Connecting')).toBeInTheDocument()
    expect(screen.getByText('No GPU is free.')).toBeInTheDocument()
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

  it('keeps an ended job until it is cleared', async () => {
    render(<MonitorPage />)
    expect(await screen.findByText('Ran 1h 01m')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear old.py' }))
    await waitFor(() =>
      expect(screen.queryByText('old.py')).not.toBeInTheDocument()
    )
    expect(commands.dismissEndedJobs).toHaveBeenCalledWith([4])
  })

  it('reads nothing while its window is hidden in the tray', async () => {
    win.visible = false
    vi.mocked(commands.monitorWatch).mockClear()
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
})
