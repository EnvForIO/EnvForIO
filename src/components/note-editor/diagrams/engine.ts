/**
 * Draws one diagram after the other in a frame that is loaded when a note
 * first has one.
 *
 * A note can come from anyone, and what draws it is a large library, so it
 * is kept apart: the frame is sandboxed, and its policy allows one script and
 * nothing else, neither the app nor the web. It also has an address of its
 * own (`desktop/diagram_frame.rs`), and by that a process of its own in
 * WebView2, so a diagram that never comes to an end holds nothing up: after
 * `LIMIT` the frame is thrown away.
 *
 * NOTE: where the web view gives such a frame no process (perhaps macOS and
 * Linux), the time limit cannot stop a drawing that never pauses.
 */
import { convertFileSrc } from '@tauri-apps/api/core'
import type { Draw, Drawing, DiagramTheme } from './drawing'

const LIMIT = 5000 // ms for one drawing
const START = 10_000 // ms for the frame to load
const REST = 60_000 // ms without work until the frame goes

const failed: Drawing = { problem: { name: 'failed', line: null } }
const tooLong: Drawing = { problem: { name: 'tooLong', line: null } }

export const isLasting = (drawing: Drawing) => drawing !== failed

function within<T>(ms: number, work: Promise<T>, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const end = new Promise<T>(resolve => {
    timer = setTimeout(() => resolve(late), ms)
  })
  return Promise.race([work, end]).finally(() => clearTimeout(timer))
}

// ---------------------------------------------------------------------------
// The frame

/** The next message of the frame that `test` takes. */
function heard<T>(
  frame: HTMLIFrameElement,
  test: (data: unknown) => T | undefined
): Promise<T> {
  return new Promise(resolve => {
    const listen = ({ source, data }: MessageEvent<unknown>) => {
      const answer = source === frame.contentWindow ? test(data) : undefined
      // Gone from the page: nobody waits for it any more.
      if (answer === undefined && frame.isConnected) return
      window.removeEventListener('message', listen)
      if (answer !== undefined) resolve(answer)
    }
    window.addEventListener('message', listen)
  })
}

let current: Promise<HTMLIFrameElement | null> | null = null
let rest: ReturnType<typeof setTimeout> | undefined
let lastId = 0

/**
 * A process that hangs lives on for about ten seconds after its frame is
 * gone, and a new frame at the same address would be put into it. So the next
 * one has another address; the first is free again when its turn comes.
 */
const ADDRESSES = ['localhost', 'r1.localhost', 'r2.localhost', 'r3.localhost']
let hung = 0

function addressOf(script: string): string {
  const host = ADDRESSES[hung % ADDRESSES.length] ?? 'localhost'
  const page = convertFileSrc('frame', 'diagram').replace('localhost', host)
  return `${page}?script=${script}`
}

async function start(): Promise<HTMLIFrameElement | null> {
  const { default: address } = await import('./frame?worker&url')
  const script = address.split('/').pop() ?? ''
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.className = 'note-diagram-frame'
  frame.src = addressOf(script)
  const ready = heard(frame, data => (data === 'ready' ? true : undefined))
  document.body.append(frame)
  if (await within(START, ready, false)) return frame
  frame.remove()
  return null
}

function stop(): void {
  void current?.then(frame => frame?.remove())
  current = null
}

const inFrame: Draw = async (source, theme, width) => {
  clearTimeout(rest)
  current ??= start()
  const frame = await current
  if (!frame) {
    current = null
    return failed
  }
  const id = ++lastId
  const answer = heard(frame, data => {
    const { id: of, drawing } = data as { id?: number; drawing?: Drawing }
    return of === id ? drawing : undefined
  })
  frame.contentWindow?.postMessage({ id, source, theme, width }, '*')
  const drawing = await within(LIMIT, answer, tooLong)
  if (drawing === tooLong) {
    stop()
    hung++
  }
  rest = setTimeout(stop, REST)
  return drawing
}

/** While developing and in tests: the server has no one file for a frame. */
const onPage: Draw = async (source, theme, width) => {
  const { drawDiagram } = await import('./mermaid')
  return drawDiagram(source, theme, width)
}

const drawNow: Draw = import.meta.env.DEV ? onPage : inFrame

// ---------------------------------------------------------------------------
// One at a time, those in sight first

interface Job {
  source: string
  theme: DiagramTheme
  width: number
  isSeen: boolean
  done(drawing: Drawing): void
}
const jobs: Job[] = []
let isBusy = false

async function work(): Promise<void> {
  if (isBusy) return
  isBusy = true
  while (jobs.length > 0) {
    const seen = jobs.findIndex(({ isSeen }) => isSeen)
    const [job] = jobs.splice(Math.max(seen, 0), 1)
    if (!job) continue
    const { source, theme, width, done } = job
    done(await drawNow(source, theme, width).catch(() => failed))
  }
  isBusy = false
}

export function draw(
  source: string,
  theme: DiagramTheme,
  width: number,
  isSeen: boolean
): Promise<Drawing> {
  return new Promise(done => {
    jobs.push({ source, theme, width, isSeen, done })
    void work()
  })
}

/** It came into sight while it waited. */
export function hurry(source: string): void {
  for (const job of jobs) if (job.source === source) job.isSeen = true
}
