/**
 * What the Jobs view says, worked out from the machines' latest samples:
 * whose each card is, the user's jobs, the free cards, and who holds how
 * much.
 *
 * Notable rules:
 * - free: nothing runs on it, under 5% use and under 10% memory for 10 s
 * - held: its memory is taken but it has not computed for 10 s
 * - this PC's programs are left out: Windows counts every desktop program
 *   that draws with the GPU, so its card goes by use and memory alone
 * - this PC and its WSL see the same card, so it is counted once
 */
import type {
  GpuProcess,
  GpuSample,
  JobRecord,
  MonitorTarget,
  RunCode,
  Sample,
  SeenJob,
} from '@/lib/tauri-bindings'
import { share } from '../format'
import { targetId } from '../machine'
import { inRow } from '@/i18n/words'

const QUIET_MS = 10_000
const IDLE_USE = 5 // percent
const IDLE_MEMORY = 10 // percent

/** The user, among the owners. No Linux user name holds a space. */
export const ME = 'the user'
/** An owner no source on the machine names. */
export const UNKNOWN = ''

export type CardState = 'mine' | 'other' | 'held' | 'free'

export interface Card {
  id: string
  target: MonitorTarget
  gpu: GpuSample
  state: CardState
  programs: { process: GpuProcess; owner: string }[] // most memory first
}

export interface Reading {
  target: MonitorTarget
  history: Sample[] // newest last
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** No sample of the last 10 s shows the card computing. */
function quiet(history: Sample[], index: number): boolean {
  const since = (history.at(-1)?.atMs ?? 0) - QUIET_MS
  return history
    .filter(s => s.atMs >= since)
    .every(s => (s.gpus.find(g => g.index === index)?.usage ?? 0) < IDLE_USE)
}

/** The user, by the account signed in with or by a name said to be theirs. */
export const ownerOf = (process: GpuProcess, myNames: string[]) =>
  process.mine || myNames.includes(process.user) ? ME : process.user

function readCard(
  { target, history }: Reading,
  gpu: GpuSample,
  myNames: string[]
): Card {
  const processes = target.kind === 'local' ? [] : gpu.processes
  const programs = processes
    .map(process => ({
      process,
      owner: ownerOf(process, myNames),
    }))
    .sort((a, b) => (b.process.gpuMemory ?? 0) - (a.process.gpuMemory ?? 0))

  const idle = quiet(history, gpu.index)
  const empty =
    programs.length === 0 &&
    share(gpu.memoryUsed ?? 0, gpu.memoryTotal ?? 0) < IDLE_MEMORY
  const state = programs.some(p => p.owner === ME)
    ? 'mine'
    : !idle
      ? 'other'
      : empty
        ? 'free'
        : 'held'
  return {
    id: `${targetId(target)}:${gpu.index}`,
    target,
    gpu,
    state,
    programs,
  }
}

/** Every card once, in the machines' order. */
export function readCards(readings: Reading[], myNames: string[]): Card[] {
  const cards = readings.flatMap(reading =>
    (reading.history.at(-1)?.gpus ?? []).map(gpu =>
      readCard(reading, gpu, myNames)
    )
  )
  // Of a card two machines see, keep the view that knows its programs.
  const best = new Map<string, Card>()
  for (const card of cards) {
    const key = card.gpu.uuid || card.id
    const seen = best.get(key)
    if (!seen || card.programs.length > seen.programs.length) {
      best.set(key, card)
    }
  }
  return cards.filter(card => best.get(card.gpu.uuid || card.id) === card)
}

/** Every card counts once, so the three add up. One of the user's is in use
 *  also while it does not compute; one that only holds memory is not free. */
export function tally(cards: Card[]) {
  const count = (state: CardState) =>
    cards.filter(card => card.state === state).length
  const [free, held] = [count('free'), count('held')]
  return { used: cards.length - free - held, held, free }
}

// ---------------------------------------------------------------------------
// The three questions: my jobs, what is free, who is using them
// ---------------------------------------------------------------------------

export interface Job {
  id: string
  target: MonitorTarget
  pids: number[] // the program its workers share, then theirs
  name: string // the script, else "root, PID 1234"
  gpus: number[]
  memoryUsed: number
  memoryTotal: number // of its cards
  runningSecs: number | null
  code: RunCode | null // the first that was read of its programs
}

/** The user's programs, those of one run together, longest running first. */
export function myJobs(cards: Card[]): Job[] {
  const jobs = new Map<string, Job>()
  for (const { target, gpu, programs } of cards) {
    for (const { process, owner } of programs) {
      if (owner !== ME) continue
      const pid = process.job || process.pid
      const id = `${targetId(target)}:${pid}`
      const job = jobs.get(id) ?? {
        id,
        target,
        pids: [pid],
        name: process.name || inRow(process.user, `PID ${process.pid}`),
        gpus: [],
        memoryUsed: 0,
        memoryTotal: 0,
        runningSecs: null,
        code: null,
      }
      if (!job.gpus.includes(gpu.index)) {
        job.gpus.push(gpu.index)
        job.memoryTotal += gpu.memoryTotal ?? 0
      }
      job.pids.push(process.pid)
      job.memoryUsed += process.gpuMemory ?? 0
      if (process.runningSecs !== null) {
        job.runningSecs = Math.max(job.runningSecs ?? 0, process.runningSecs)
      }
      const { code } = process
      if (code && (!job.code || code.readAt < job.code.readAt)) job.code = code
      jobs.set(id, job)
    }
  }
  return [...jobs.values()].sort(
    (a, b) => (b.runningSecs ?? 0) - (a.runningSecs ?? 0)
  )
}

/** A launcher that starts its next worker within this is the same job. */
const SAME_JOB_MS = 150_000

/** Rust's record of a job: with alerts on, or once the user wrote on it.
 *  One that started after the record was last seen only has its process id. */
export function recordOf(
  job: Job,
  running: JobRecord[],
  now: number
): JobRecord | undefined {
  const startedAt = now - (job.runningSecs ?? Infinity) * 1000
  return running.find(
    record =>
      targetId(record.target) === targetId(job.target) &&
      job.pids.includes(record.pid) &&
      startedAt <= record.lastSeenAt + SAME_JOB_MS
  )
}

/** What Rust needs to know a job by, to keep something on it. */
export const seenJob = (job: Job, now: number): SeenJob => ({
  target: job.target,
  pids: job.pids,
  name: job.name,
  gpus: job.gpus,
  startedAt: job.runningSecs === null ? null : now - job.runningSecs * 1000,
  seenAt: now,
})

export interface FreeCards {
  id: string
  target: MonitorTarget
  name: string
  gpus: number[]
  memoryFree: number // of the fullest of them
}

/** The free cards, those of one model on one machine together. */
export function freeCards(cards: Card[]): FreeCards[] {
  const groups = new Map<string, FreeCards>()
  for (const { target, gpu, state } of cards) {
    if (state !== 'free') continue
    const id = `${targetId(target)}:${gpu.name}`
    const memoryFree = (gpu.memoryTotal ?? 0) - (gpu.memoryUsed ?? 0)
    const group = groups.get(id)
    groups.set(id, {
      id,
      target,
      name: gpu.name,
      gpus: [...(group?.gpus ?? []), gpu.index],
      memoryFree: Math.min(group?.memoryFree ?? Infinity, memoryFree),
    })
  }
  return [...groups.values()]
}

export interface Person {
  owner: string
  cards: number
  memory: number
}

/** Who has programs on the cards: the user first, then most cards first. */
export function people(cards: Card[]): Person[] {
  const found = new Map<string, Person>()
  for (const { programs } of cards) {
    const here = new Set<string>()
    for (const { process, owner } of programs) {
      const person = found.get(owner) ?? { owner, cards: 0, memory: 0 }
      if (!here.has(owner)) person.cards += 1
      here.add(owner)
      person.memory += process.gpuMemory ?? 0
      found.set(owner, person)
    }
  }
  return [...found.values()].sort(
    (a, b) =>
      Number(b.owner === ME) - Number(a.owner === ME) ||
      b.cards - a.cards ||
      b.memory - a.memory
  )
}
