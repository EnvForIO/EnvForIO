import { beforeEach, expect, it, vi } from 'vitest'
import html from '../index.html?raw'

// The guard is an inline script of index.html, run here on its own.
const guard = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''
const invoke = vi.fn()
const reload = vi.fn()

function start() {
  document.body.innerHTML = '<div id="root"></div>'
  invoke.mockResolvedValue(null)
  Object.assign(window, { __TAURI_INTERNALS__: { invoke } })
  // jsdom's location cannot be replaced, so the script is given its own.
  new Function('location', guard)({ reload })
}
const text = () => document.getElementById('root')?.textContent ?? ''

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  sessionStorage.clear()
})

it('logs why a start failed and reloads once', async () => {
  start()
  window.startFailed(new Error('Unable to preload CSS'))
  await vi.advanceTimersByTimeAsync(1000)
  expect(invoke).toHaveBeenCalledWith('log_failed_start', {
    reason: 'Error: Unable to preload CSS',
  })
  expect(reload).toHaveBeenCalledTimes(1)
  expect(text()).toBe('')
})

it('says so with a Reload button when the reload fails too', async () => {
  start()
  window.startFailed('x')
  await vi.advanceTimersByTimeAsync(1000)
  start()
  window.startFailed('x')
  await vi.advanceTimersByTimeAsync(1000)
  expect(reload).toHaveBeenCalledTimes(1)
  expect(text()).toContain('EnvForIO could not open this window')
  document.querySelector('button')?.click()
  expect(reload).toHaveBeenCalledTimes(2)
})

it('reloads even when Rust does not answer', async () => {
  start()
  invoke.mockReturnValue(new Promise(() => undefined))
  window.startFailed('x')
  await vi.advanceTimersByTimeAsync(1000)
  expect(reload).toHaveBeenCalledTimes(1)
})

it('notices a script file that does not load', async () => {
  start()
  const script = document.createElement('script')
  document.head.append(script)
  script.dispatchEvent(new Event('error'))
  await vi.advanceTimersByTimeAsync(1000)
  expect(reload).toHaveBeenCalledTimes(1)
  script.remove()
})

it('notices a start that hangs, and leaves one that worked alone', async () => {
  start()
  window.startWorked()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(reload).not.toHaveBeenCalled()
  start()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(reload).toHaveBeenCalledTimes(1)
})
