import { describe, expect, it } from 'vitest'
import type { GpuSample, Sample } from '@/lib/tauri-bindings'
import { heat } from './format'
import { gpuSummary, hottest, status, targetId, troubles } from './machine'

const gpu = (name: string, usage: number, temperature: number): GpuSample => ({
  index: 0,
  uuid: '',
  name,
  usage,
  memoryUsed: 1,
  memoryTotal: 10,
  temperature,
  powerWatts: null,
  powerLimitWatts: null,
  fanPercent: null,
  clockMhz: null,
  processes: [],
})

const sample = (cpu: number, gpus: GpuSample[]): Sample => ({
  atMs: 1,
  cpu: { usage: cpu, cores: [], frequencyMhz: 0 },
  memory: { used: 1, total: 10, swapUsed: 0, swapTotal: 0 },
  gpus,
  disk: { read: 0, written: 0 },
  drives: [],
  error: null,
})

describe('monitor machine facts', () => {
  it('status is the worst reading, or why there is none', () => {
    expect(status(undefined, undefined)).toBe('connecting')
    expect(status(sample(10, []), 'Permission denied')).toBe('unreachable')
    expect(status(sample(10, [gpu('A', 20, 50)]), undefined)).toBe('normal')
    expect(status(sample(10, [gpu('A', 100, 80)]), undefined)).toBe('busy')
    expect(status(sample(100, [gpu('A', 0, 50)]), undefined)).toBe('normal')
    expect(status(sample(100, []), undefined)).toBe('busy')
    expect(status(sample(10, [gpu('A', 20, 86)]), undefined)).toBe('attention')
  })

  it('trouble is heat, full memory and a full drive, never load', () => {
    const GB = 1024 ** 3
    const drive = (mount: string, total: number, free: number) => ({
      name: mount,
      mount,
      total: total * GB,
      available: free * GB,
      removable: mount === 'E:',
    })
    const s = sample(100, [gpu('A', 100, 84), gpu('A', 100, 85)])
    s.memory.used = 9.6
    s.drives = [
      drive('/', 100, 1),
      drive('/data', 16_000, 500), // 97 %, and still room
      drive('E:', 4, 0),
    ]
    expect(troubles(s)).toEqual([
      { kind: 'hot', gpu: 0, celsius: 85 },
      { kind: 'memory' },
      { kind: 'disk', mount: '/' },
    ])
  })

  it('summarises GPUs by model and finds the hottest', () => {
    const s = sample(0, [
      gpu('NVIDIA A100-SXM4-80GB', 0, 40),
      gpu('NVIDIA A100-SXM4-80GB', 0, 61),
      gpu('NVIDIA GeForce RTX 3090', 0, 55),
    ])
    expect(gpuSummary(s.gpus)).toBe('2 × A100-SXM4-80GB + RTX 3090')
    expect(hottest(s)).toBe(61)
    expect(hottest(sample(0, []))).toBeNull()
  })

  it('ids and heat colours', () => {
    expect(targetId({ kind: 'ssh', host: 'gpu1' })).toBe('ssh:gpu1')
    expect(heat(0)).toBe('var(--level-idle)')
    expect(heat(100)).toContain('var(--level-bad-fill) 100%')
    expect(heat(150)).toBe(heat(100))
  })
})
