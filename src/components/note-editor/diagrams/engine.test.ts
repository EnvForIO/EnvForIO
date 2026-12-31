/** Frame and time limit, with a frame that a test answers for. */
import { afterEach, expect, it, vi } from 'vitest'
import type { DiagramTheme } from './drawing'

vi.mock('./frame?worker&url', () => ({ default: '/assets/frame-a1.js' }))
vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (path: string, scheme: string) =>
    `http://${scheme}.localhost/${path}`,
}))

const theme = {} as DiagramTheme
const frame = () => document.querySelector('iframe')

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

/** What the frame would post; jsdom loads none. */
const say = (data: unknown) =>
  window.dispatchEvent(
    new MessageEvent('message', { data, source: frame()?.contentWindow })
  )

it('throws the frame away when a drawing never ends, and goes on', async () => {
  vi.useFakeTimers()
  vi.stubEnv('DEV', false)
  const { draw } = await import('./engine')
  const first = draw('a', theme, 0, true)
  await vi.waitFor(() => expect(frame()).not.toBeNull())
  const old = frame()
  expect(old?.getAttribute('sandbox')).toBe('allow-scripts')
  expect(old?.src).toBe('http://diagram.localhost/frame?script=frame-a1.js')
  say('ready')
  await vi.advanceTimersByTimeAsync(5100)
  expect(await first).toEqual({ problem: { name: 'tooLong', line: null } })
  expect(old?.isConnected).toBe(false)

  const second = draw('b', theme, 0, true)
  await vi.waitFor(() => expect(frame()).not.toBeNull())
  // Not in the process that hangs.
  expect(frame()?.src).toContain('http://diagram.r1.localhost/')
  say('ready')
  await vi.advanceTimersByTimeAsync(0)
  say({ id: 1, drawing: { svg: 'late' } }) // of the one given up
  say({ id: 2, drawing: { svg: 'b' } })
  expect(await second).toEqual({ svg: 'b' })
})
