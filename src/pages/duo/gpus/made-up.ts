/** Made-up readings for the tests of the GPU card. */
import type {
  GpuProcess,
  GpuSample,
  MonitorTarget,
  Sample,
} from '@/lib/tauri-bindings'

const GB = 1024 ** 3

export const server = (host: string): MonitorTarget => ({ kind: 'ssh', host })

export const program = (is: Partial<GpuProcess>): GpuProcess => ({
  pid: 100,
  user: 'me',
  gpuMemory: 20 * GB,
  runningSecs: 3600,
  mine: false,
  name: '',
  job: 0,
  code: null,
  ...is,
})

/** Busy with these programs, or free. */
export const gpu = (
  index: number,
  processes: GpuProcess[] = [],
  is: Partial<GpuSample> = {}
): GpuSample => ({
  index,
  uuid: '',
  name: 'NVIDIA GeForce RTX 4090',
  usage: processes.length > 0 ? 97 : 0,
  memoryUsed: processes.length > 0 ? 21 * GB : 0,
  memoryTotal: 24 * GB,
  temperature: 60,
  powerWatts: null,
  powerLimitWatts: null,
  fanPercent: null,
  clockMhz: null,
  processes,
  ...is,
})

export const sample = (gpus: GpuSample[], atMs: number): Sample => ({
  atMs,
  cpu: { usage: 5, cores: [5], frequencyMhz: 3000 },
  memory: { used: 8 * GB, total: 64 * GB, swapUsed: 0, swapTotal: 0 },
  gpus,
  disk: { read: 0, written: 0 },
  drives: [],
  error: null,
})
