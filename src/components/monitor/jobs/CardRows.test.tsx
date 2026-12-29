/** The card with more about a GPU: what it says, and how it opens. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GpuProcess, GpuSample, MonitorTarget } from '@/lib/tauri-bindings'
import { watchKeys } from '@/lib/moved-by-key'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import type { MachineReading } from '../readings'
import { CardRows } from './CardRows'
import { readCards } from './facts'

const lab: MonitorTarget = { kind: 'ssh', host: 'lab' }
const GB = 1024 ** 3

const program = (pid: number, more: Partial<GpuProcess> = {}): GpuProcess => ({
  pid,
  user: 'ann',
  gpuMemory: pid * GB,
  runningSecs: 60 * pid,
  mine: false,
  name: '',
  job: 0,
  code: null,
  ...more,
})
const gpu = (index: number, more: Partial<GpuSample> = {}) =>
  ({
    index,
    uuid: '',
    name: 'NVIDIA GeForce RTX 4090',
    usage: 96,
    memoryUsed: 20 * GB,
    memoryTotal: 24 * GB,
    temperature: 71,
    powerWatts: 310,
    powerLimitWatts: 450,
    processes: [],
    ...more,
  }) as GpuSample

const onOpen = vi.fn()
const rows = (
  gpus: GpuSample[],
  target: MonitorTarget = lab,
  answered = true
) => {
  const samples = [{ atMs: 0, gpus }] as unknown as MachineReading['samples']
  const cards = readCards([{ target, history: samples }], [])
  const reading: MachineReading = {
    target,
    samples,
    last: samples[0],
    answered,
    state: answered ? 'normal' : 'unreachable',
  }
  return (
    <CardRows
      machines={[reading]}
      cards={answered ? cards : []}
      lastCards={answered ? [] : cards}
      picked={null}
      found={new Set()}
      onOpen={onOpen}
    />
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  onOpen.mockClear()
})
afterEach(() => void vi.useRealTimers())

const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const block = (index: number) =>
  screen.getByRole('button', { name: new RegExp(`GPU ${index},`) })
const card = () => document.body.querySelector<HTMLElement>('[data-gpu-card]')
const programs = () =>
  [...(card()?.querySelectorAll('li') ?? [])].map(li => li.textContent)

it('says who runs what, the biggest first, and counts the rest', () => {
  const eight = [1, 2, 3, 4, 5, 6, 7].map(pid => program(pid))
  render(
    rows([
      gpu(0, {
        processes: [
          ...eight,
          program(8, { mine: true, name: 'train.py', user: 'me' }),
        ],
      }),
    ])
  )
  fireEvent.pointerEnter(block(0))
  pass(299)
  expect(card()).toBeNull()
  pass(1)
  expect(card()).toHaveTextContent('GPU 0, RTX 4090')
  expect(card()).toHaveTextContent('96% use20.0 GB of 24.0 GB71°C310 of 450 W')
  expect(programs()).toEqual([
    'Youtrain.py, PID 88.0 GB8m',
    'annPID 77.0 GB7m',
    'annPID 66.0 GB6m',
    'annPID 55.0 GB5m',
    'annPID 44.0 GB4m',
    'annPID 33.0 GB3m',
    'and 2 more',
  ])
})

it('never says what someone else runs, and leaves out what is not known', () => {
  const { container } = render(
    rows([
      gpu(0, {
        memoryUsed: null,
        powerWatts: null,
        processes: [
          program(1, { user: '', name: 'secret.py', gpuMemory: null }),
        ],
      }),
    ])
  )
  fireEvent.pointerEnter(block(0))
  pass(300)
  expect(programs()).toEqual(['Other userPID 11m'])
  expect(card()).toHaveTextContent('96% use71°COther')
  expect(container.ownerDocument.body.innerHTML).not.toContain('secret.py')
})

it('changes in place, keeps the order, and goes with its GPU', () => {
  const two = (a: number, b: number) =>
    rows([
      gpu(0, {
        usage: a,
        processes: [
          program(1, { gpuMemory: a * GB }),
          program(2, { gpuMemory: b * GB }),
        ],
      }),
    ])
  const { rerender } = render(two(90, 50))
  fireEvent.pointerEnter(block(0))
  pass(300)
  rerender(two(40, 50))
  expect(card()).toHaveTextContent('In use40% use')
  expect(programs()).toEqual(['annPID 140.0 GB1m', 'annPID 250.0 GB2m'])
  rerender(rows([gpu(1)]))
  expect(card()).toBeNull()
})

it('goes on to the next GPU at once, and closes a moment after both are left', () => {
  render(rows([gpu(0), gpu(1)]))
  fireEvent.pointerEnter(block(0))
  pass(300)
  fireEvent.pointerLeave(block(0))
  fireEvent.pointerEnter(block(1))
  expect(card()).toHaveTextContent('GPU 1')
  fireEvent.pointerLeave(block(1))
  fireEvent.pointerEnter(card()?.parentElement as Element)
  pass(1000)
  fireEvent.click(card() as Element)
  expect(onOpen).not.toHaveBeenCalled()
  fireEvent.pointerLeave(card()?.parentElement as Element)
  pass(200)
  expect(card()).toBeNull()
})

it('is one Tab stop per machine, and the arrows show each GPU', () => {
  watchKeys(new AbortController().signal)
  render(rows([gpu(0), gpu(1), gpu(2)]))
  expect(screen.getByRole('group', { name: 'lab' })).toBeInTheDocument()
  expect([0, 1, 2].map(i => block(i).tabIndex)).toEqual([0, -1, -1])
  block(0).focus()
  const key = (name: string) =>
    fireEvent.keyDown(document.activeElement as Element, { key: name })
  key('ArrowRight')
  expect(block(1)).toHaveFocus()
  expect(card()).toHaveTextContent('GPU 1')
  key('Escape')
  expect(card()).toBeNull()
  expect([0, 1, 2].map(i => block(i).tabIndex)).toEqual([-1, 0, -1])
  key('End')
  expect(block(2)).toHaveFocus()
  key('Home')
  expect(block(0)).toHaveFocus()
  fireEvent.click(block(0))
  expect(onOpen).toHaveBeenCalledWith(lab)
})

it('says when a reading is old, and what Windows does not tell', () => {
  const { unmount } = render(rows([gpu(0)], lab, false))
  fireEvent.pointerEnter(block(0))
  pass(300)
  expect(card()).toHaveTextContent(/^Last reading/)
  unmount()
  render(rows([gpu(0, { processes: [program(1)] })], { kind: 'local' }))
  fireEvent.pointerEnter(block(0))
  pass(300)
  expect(card()).toHaveTextContent('Windows does not tell')
  expect(programs()).toEqual([])
})
