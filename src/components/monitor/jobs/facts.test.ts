import { describe, expect, it } from 'vitest'
import type {
  GpuProcess,
  GpuSample,
  JobRecord,
  MonitorTarget,
  RunCode,
  Sample,
} from '@/lib/tauri-bindings'
import {
  freeCards,
  ME,
  myJobs,
  people,
  readCards,
  recordOf,
  UNKNOWN,
} from './facts'

const GB = 1024 ** 3
const lab: MonitorTarget = { kind: 'ssh', host: 'lab' }
const local: MonitorTarget = { kind: 'local' }
const wsl: MonitorTarget = { kind: 'wsl', distro: 'Ubuntu' }

const gpu = (index: number, change: Partial<GpuSample> = {}): GpuSample => ({
  index,
  uuid: `GPU-${index}`,
  name: 'A100',
  usage: 0,
  memoryUsed: 0,
  memoryTotal: 80 * GB,
  temperature: null,
  powerWatts: null,
  powerLimitWatts: null,
  fanPercent: null,
  clockMhz: null,
  processes: [],
  ...change,
})

const program = (
  pid: number,
  user: string,
  change: Partial<GpuProcess> = {}
): GpuProcess => ({
  pid,
  user,
  gpuMemory: 10 * GB,
  runningSecs: 60,
  mine: false,
  name: '',
  job: 0,
  code: null,
  ...change,
})

const sample = (atMs: number, gpus: GpuSample[]): Sample => ({
  atMs,
  cpu: { usage: 0, cores: [], frequencyMhz: 0 },
  memory: { used: 0, total: 1, swapUsed: 0, swapTotal: 0 },
  gpus,
  disk: { read: 0, written: 0 },
  drives: [],
  error: null,
})

const now = (target: MonitorTarget, ...gpus: GpuSample[]) => ({
  target,
  history: [sample(60_000, gpus)],
})
const states = (...readings: Parameters<typeof readCards>[0]) =>
  readCards(readings, []).map(c => c.state)

describe('whose a card is', () => {
  it('is free only with no program, no use and little memory', () => {
    expect(
      states(
        now(
          lab,
          gpu(0),
          gpu(1, { memoryUsed: 60 * GB }), // held by a program we cannot see
          gpu(2, { usage: 90 }),
          gpu(3, { processes: [program(1, 'liu')] }), // idle, memory taken
          gpu(4, { usage: 90, processes: [program(2, 'chen')] }),
          gpu(5, { processes: [program(3, 'me', { mine: true })] })
        )
      )
    ).toEqual(['free', 'held', 'other', 'held', 'other', 'mine'])
  })

  it('has to be quiet for 10 s, so a pause between batches is not idle', () => {
    const history = (usedAt: number) => [
      sample(usedAt, [gpu(0, { usage: 80 })]),
      sample(60_000, [gpu(0)]),
    ]
    expect(states({ target: lab, history: history(55_000) })).toEqual(['other'])
    expect(states({ target: lab, history: history(45_000) })).toEqual(['free'])
  })

  it('ignores the desktop programs on this PC', () => {
    const desktop = [program(1, 'me'), program(2, 'me')]
    const cards = readCards(
      [now(local, gpu(0, { processes: desktop }))],
      ['me']
    )
    expect(cards[0]?.state).toBe('free')
    expect(people(cards)).toEqual([])
  })

  it('counts the card this PC and its WSL share once', () => {
    const cards = readCards([now(local, gpu(0)), now(wsl, gpu(0))], [])
    expect(cards.map(c => c.target.kind)).toEqual(['local'])
    const used = gpu(0, { processes: [program(1, 'me', { mine: true })] })
    const known = readCards([now(local, gpu(0)), now(wsl, used)], [])
    expect(known.map(c => c.target.kind)).toEqual(['wsl'])
  })

  it('keeps cards without an id apart', () => {
    const blank = { uuid: '' }
    expect(states(now(lab, gpu(0, blank), gpu(1, blank)))).toHaveLength(2)
  })
})

describe('the three questions', () => {
  const rank = (pid: number, secs: number) =>
    program(pid, 'me', {
      mine: true,
      name: 'train.py',
      job: 100,
      runningSecs: secs,
    })

  it('puts the cards of one run in one job', () => {
    const cards = readCards(
      [
        now(
          lab,
          gpu(0, {
            processes: [
              rank(101, 50),
              program(7, 'me', {
                mine: true,
                name: 'eval.py',
                job: 7,
                runningSecs: 9,
              }),
            ],
          }),
          gpu(1, { processes: [rank(102, 55)] })
        ),
      ],
      []
    )
    expect(myJobs(cards)).toMatchObject([
      {
        name: 'train.py',
        gpus: [0, 1],
        memoryUsed: 20 * GB,
        memoryTotal: 160 * GB,
        runningSecs: 55,
      },
      { name: 'eval.py', gpus: [0], runningSecs: 9 },
    ])
  })

  it('takes the code that was read first of the programs of a run', () => {
    const read = (pid: number, readAt: number | null) => {
      const code: RunCode = {
        folder: '/seg',
        commit: 'a'.repeat(40),
        branch: 'main',
        changed: 0,
        readAt: readAt ?? 0,
      }
      return { ...rank(pid, 50), code: readAt === null ? null : code }
    }
    const processes = [
      read(101, null),
      read(102, 9),
      read(103, 5),
      read(104, 7),
    ]
    const [job] = myJobs(readCards([now(lab, gpu(0, { processes }))], []))
    expect(job?.code?.readAt).toBe(5)
  })

  it('takes the names the user says are theirs', () => {
    const cards = readCards(
      [now(lab, gpu(0, { processes: [program(9, 'root')] }))],
      ['root']
    )
    expect(cards[0]?.state).toBe('mine')
    expect(myJobs(cards)).toMatchObject([
      { id: 'ssh:lab:9', name: 'root, PID 9' },
    ])
  })

  it('groups free cards by machine and model', () => {
    const cards = readCards(
      [
        now(
          lab,
          gpu(0),
          gpu(1, { memoryUsed: 2 * GB }),
          gpu(2, { name: 'T4' })
        ),
      ],
      []
    )
    expect(freeCards(cards)).toMatchObject([
      { name: 'A100', gpus: [0, 1], memoryFree: 78 * GB },
      { name: 'T4', gpus: [2] },
    ])
  })

  it('counts a person once per card, the user first', () => {
    const cards = readCards(
      [
        now(
          lab,
          gpu(0, { processes: [program(1, 'chen'), program(2, 'chen')] }),
          gpu(1, { processes: [program(3, 'chen'), program(4, '')] }),
          gpu(2, { processes: [program(5, 'me', { mine: true })] })
        ),
      ],
      []
    )
    expect(people(cards)).toEqual([
      { owner: ME, cards: 1, memory: 10 * GB },
      { owner: 'chen', cards: 2, memory: 30 * GB },
      { owner: UNKNOWN, cards: 1, memory: 10 * GB },
    ])
  })
})

describe('the record of a running job', () => {
  const mine = program(8, 'me', { mine: true, job: 7, name: 'train.py' })
  const [job] = myJobs(readCards([now(lab, gpu(0, { processes: [mine] }))], []))
  const record = (change: Partial<JobRecord>) =>
    ({ target: lab, pid: 7, lastSeenAt: 0, ...change }) as JobRecord
  const find = (change: Partial<JobRecord>) =>
    job && recordOf(job, [record(change)], 60_000) // it started at 0

  it('is found by its launcher or one of its programs', () => {
    expect(find({})).toBeDefined()
    expect(find({ pid: 8 })).toBeDefined()
    expect(find({ pid: 9 })).toBeUndefined()
    expect(find({ target: { kind: 'ssh', host: 'dgx' } })).toBeUndefined()
  })

  it('is not that of an older job with the same process id', () => {
    expect(find({ lastSeenAt: -200_000 })).toBeUndefined()
  })
})
