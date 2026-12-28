/**
 * Facts about one machine on the overview, worked out from its latest
 * sample: how it is doing, what its GPUs are, how hot it runs.
 */
import type { GpuSample, MonitorTarget, Sample } from '@/lib/tauri-bindings'
import { LEVEL_COLOR, share, tempLevel, type Level } from './format'

export type Status =
  'connecting' | 'unreachable' | 'normal' | 'busy' | 'attention'

export const STATUS_LEVEL: Record<Status, Level | null> = {
  connecting: null,
  unreachable: 'bad',
  normal: 'ok',
  busy: 'ok',
  attention: 'bad',
}

/** A status's threshold colour; grey while connecting. */
export function statusColor(state: Status) {
  const lvl = STATUS_LEVEL[state]
  return lvl ? LEVEL_COLOR[lvl] : 'var(--m-muted)'
}

export const KIND_LABEL: Record<MonitorTarget['kind'], string> = {
  local: 'Local',
  wsl: 'WSL',
  ssh: 'SSH',
}

/** What needs the user: a machine in use to the full does not. */
export type Trouble =
  | { kind: 'hot'; gpu: number; celsius: number }
  | { kind: 'memory' }
  | { kind: 'disk'; mount: string }

const FULL = 95 // percent
const ROOM = 100 * 1024 ** 3 // 5 % of a large drive is still plenty
const BUSY = 50 // percent

/** The one rule for the word and for the red of a figure or a bar. */
export const isMemoryFull = ({ memory }: Sample) =>
  share(memory.used, memory.total) >= FULL
export const isDriveFull = (d: Sample['drives'][number]) =>
  !d.removable &&
  share(d.total - d.available, d.total) >= FULL &&
  d.available < ROOM

export function troubles(sample: Sample): Trouble[] {
  return [
    ...sample.gpus.flatMap(({ index, temperature }) =>
      temperature !== null && tempLevel(temperature) === 'bad'
        ? [{ kind: 'hot' as const, gpu: index, celsius: temperature }]
        : []
    ),
    ...(isMemoryFull(sample) ? [{ kind: 'memory' as const }] : []),
    ...sample.drives
      .filter(isDriveFull)
      .map(d => ({ kind: 'disk' as const, mount: d.mount })),
  ]
}

/** Load is no trouble: it only tells busy from normal, by the GPUs if any. */
export function status(
  sample: Sample | undefined,
  error: string | undefined
): Status {
  if (error) return 'unreachable'
  if (!sample) return 'connecting'
  if (troubles(sample).length > 0) return 'attention'
  const load =
    sample.gpus.length > 0
      ? Math.max(...sample.gpus.map(g => g.usage ?? 0))
      : sample.cpu.usage
  return load >= BUSY ? 'busy' : 'normal'
}

/** "NVIDIA GeForce RTX 3080" reads as "RTX 3080". */
export const gpuName = (name: string) =>
  name
    .replace(/^NVIDIA\s+/i, '')
    .replace(/^GeForce\s+/i, '')
    .trim()

/** "GPU 3, RTX 4090" */
export const gpuTitle = (gpu: GpuSample) =>
  `GPU ${gpu.index}, ${gpuName(gpu.name)}`

/** "8 × A100-SXM4-80GB", or "2 × RTX 4090 + RTX 3090" for mixed cards. */
export function gpuSummary(gpus: GpuSample[]): string {
  const counts = new Map<string, number>()
  for (const g of gpus) {
    const name = gpuName(g.name)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts]
    .map(([name, n]) => (n > 1 ? `${n} × ${name}` : name))
    .join(' + ')
}

/** The hottest GPU, in °C, or null with no GPU temperatures. */
export function hottest(sample: Sample | undefined): number | null {
  const temps = (sample?.gpus ?? []).flatMap(g =>
    g.temperature === null ? [] : [g.temperature]
  )
  return temps.length === 0 ? null : Math.max(...temps)
}

/** A stable string for a machine, for keys and the store. */
export const targetId = (t: MonitorTarget) =>
  t.kind === 'local'
    ? 'local'
    : t.kind === 'wsl'
      ? `wsl:${t.distro}`
      : `ssh:${t.host}`
