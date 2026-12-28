import { describe, expect, it } from 'vitest'
import type {
  GpuSample,
  JobRecord,
  MonitorTarget,
  Sample,
} from '@/lib/tauri-bindings'
import { glance } from './glance'

const lab: MonitorTarget = { kind: 'ssh', host: 'lab' }
const dgx: MonitorTarget = { kind: 'ssh', host: 'dgx' }

/** One card with the user's program on it, and one free. */
const sample = (atMs: number) =>
  ({
    atMs,
    gpus: [true, false].map((mine, index) => ({
      index,
      uuid: '',
      usage: 0,
      memoryUsed: 0,
      memoryTotal: 1,
      processes: mine ? [{ pid: 1, job: 0, mine, name: 'a.py' }] : [],
    })) as unknown as GpuSample[],
  }) as Sample

const nothing = {
  machines: [lab, dgx],
  history: {},
  errors: {},
  myNames: [],
  alerts: [],
  running: [],
  ended: [],
}
const job = { target: lab, lastSeenAt: 900 } as JobRecord

describe('the machines in one line', () => {
  it('says nothing without machines or without anything to say', () => {
    expect(glance(nothing)).toBeNull()
    const thisPc = { machines: [{ kind: 'local' as const }] }
    expect(glance({ ...nothing, ...thisPc, ended: [job] })).toBeNull()
  })

  it('trusts the followed jobs over an old reading of their machine', () => {
    const seen = {
      ...nothing,
      alerts: [lab],
      history: { 'ssh:lab': [sample(500)], 'ssh:dgx': [sample(600)] },
    }
    // The job on lab has ended since; the one on dgx is not followed.
    expect(glance({ ...seen, ended: [job] })).toEqual({
      running: 1,
      ended: 1,
      free: 2,
      at: 500,
    })
    expect(glance({ ...seen, running: [job] })?.running).toBe(2)
  })

  it('tells the time of what it says, and none when nothing was read', () => {
    const followed = { ...nothing, alerts: [lab], running: [job] }
    expect(glance(followed)?.at).toBe(900)
    expect(glance({ ...nothing, ended: [job] })?.at).toBeNull()
  })

  it('counts a job with a title once, and not from its record alone', () => {
    const noted = { ...nothing, running: [job] }
    expect(glance(noted)).toBeNull()
    const history = { 'ssh:lab': [sample(500)] }
    expect(glance({ ...noted, history })?.running).toBe(1)
  })

  it('leaves out a machine it cannot read', () => {
    const lost = {
      history: { 'ssh:lab': [sample(500)] },
      errors: { 'ssh:lab': 'closed' },
    }
    expect(glance({ ...nothing, ...lost })).toBeNull()
  })
})
