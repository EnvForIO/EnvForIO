/**
 * Why a machine does not answer, in words that say what to do. Rust hands on
 * the last line `ssh` wrote; what is not known here is shown as it came.
 */
import type { TFunction } from 'i18next'
import type { MonitorTarget } from '@/lib/tauri-bindings'

const REASONS = [
  ['name', /could not resolve|name or service not known|no such host/i],
  ['hostKey', /host key verification failed|identification has changed/i],
  ['key', /permission denied|too many authentication failures/i],
  ['timeout', /timed out|unreachable|no route to host/i],
  ['refused', /connection refused/i],
  ['lost', /connection (closed|reset|to .* closed)|broken pipe/i],
] as const

export function whySilent(
  error: string | undefined,
  target: MonitorTarget,
  t: TFunction
): string {
  if (!error) return ''
  const known = REASONS.find(([, pattern]) => pattern.test(error))
  if (!known) return error
  const host = target.kind === 'ssh' ? target.host : ''
  return t(`monitor.silence.${known[0]}`, { host })
}

const KEY = 'monitor-last-seen'
const APART_MS = 60_000
let keptAt = 0

/** When each machine last answered, also before this start of the app. */
export function seenBefore(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return Object.fromEntries(
      Object.entries(saved ?? {}).filter(([, at]) => typeof at === 'number')
    )
  } catch {
    return {} // only a convenience: then it is not known
  }
}

/** Written once a minute, not with every reading. */
export function keepSeen(lastSeen: Record<string, number>) {
  if (Date.now() - keptAt < APART_MS) return
  keptAt = Date.now()
  try {
    localStorage.setItem(KEY, JSON.stringify(lastSeen))
  } catch {
    // Not remembered.
  }
}
