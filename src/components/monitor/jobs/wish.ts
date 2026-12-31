/**
 * A request to be told when GPUs are free, in words and against what Monitor
 * shows. The waiting itself is Rust's (`domain/free_cards.rs`); here only
 * what the user can see already is told, by the same rules: together on one
 * server, and large enough.
 */
import type { TFunction } from 'i18next'
import type {
  CardRequest,
  CardWish,
  FoundCards,
  FreeCard,
  MonitorTarget,
} from '@/lib/tauri-bindings'
import { bytes } from '../format'
import { gpuName, targetId } from '../machine'
import type { MachineReading } from '../readings'
import type { Card } from './facts'
import { named } from '@/i18n/words'

export const isWaiting = (request: CardRequest) =>
  request.found === null && !request.expired

/** GB of 10^9 bytes: a card sold as "24 GB" reports a little less than 24
 *  of the larger ones Monitor shows. */
const isLargeEnough = (memory: number, wish: CardWish) =>
  memory >= (wish.memoryGb ?? 0) * 1e9

/** The machines a request can look at: GPUs one waits for are on servers. */
export function serversOf(
  wish: CardWish,
  machines: MonitorTarget[]
): MonitorTarget[] {
  const chosen = new Set(wish.servers.map(targetId))
  return machines.filter(
    m => m.kind === 'ssh' && (chosen.size === 0 || chosen.has(targetId(m)))
  )
}

export type FreeAlready = Omit<FoundCards, 'at'>

/** What the wish asks for, if one of the servers shows it free right now. */
export function freeAlready(
  wish: CardWish,
  machines: MonitorTarget[],
  cards: Card[]
): FreeAlready | null {
  for (const server of serversOf(wish, machines)) {
    const fitting = cards
      .filter(c => targetId(c.target) === targetId(server))
      .filter(c => c.state === 'free')
      .map(({ gpu }) => ({
        index: gpu.index,
        name: gpu.name,
        memoryFree: (gpu.memoryTotal ?? 0) - (gpu.memoryUsed ?? 0),
      }))
      .filter(c => isLargeEnough(c.memoryFree, wish))
    if (fitting.length >= wish.count) {
      return { server, cards: fitting }
    }
  }
  return null
}

/** No server has such GPUs at all, busy or not. Only said once every one of
 *  them has shown its GPUs. */
export function isBeyond(wish: CardWish, readings: MachineReading[]): boolean {
  const machines = readings.map(r => r.target)
  const wanted = new Set(serversOf(wish, machines).map(targetId))
  const asked = readings.filter(r => wanted.has(targetId(r.target)))
  return asked.every(
    ({ last }) =>
      last !== undefined &&
      last.gpus.filter(g => isLargeEnough(g.memoryTotal ?? 0, wish)).length <
        wish.count
  )
}

/** `free`: all are still. `taken`: one is not. `unknown`: no answer now. */
export function stillFree(
  found: FoundCards,
  cards: Card[]
): 'free' | 'taken' | 'unknown' {
  const here = cards.filter(c => targetId(c.target) === targetId(found.server))
  if (here.length === 0) return 'unknown'
  const free = new Set(
    here.filter(c => c.state === 'free').map(c => c.gpu.index)
  )
  return found.cards.every(c => free.has(c.index)) ? 'free' : 'taken'
}

// ---------------------------------------------------------------------------
// In words, and in place

/** "2 GPUs with 40 GB" */
export const wishText = (wish: CardWish, t: TFunction): string =>
  wish.memoryGb === null
    ? t('monitor.jobs.cards', { count: wish.count })
    : t('monitor.ask.cardsWith', { count: wish.count, memory: wish.memoryGb })

/** "GPU 2, 3" */
export const numbers = (cards: FreeCard[]) =>
  `GPU ${cards.map(c => c.index).join(', ')}`

/** The ids of the found ones among the `Card`s. */
export const foundIds = (found: FoundCards | null | undefined) =>
  new Set(found?.cards.map(c => `${targetId(found.server)}:${c.index}`))

/** "GPU 2, 3: RTX 4090, 23.6 GB free each"; no model if they differ. */
export function foundText({ cards }: FoundCards, t: TFunction): string {
  const names = new Set(cards.map(c => gpuName(c.name)))
  const [name] = names
  if (names.size !== 1 || !name) return numbers(cards)
  const what = t('monitor.jobs.memoryFree', {
    count: cards.length,
    name,
    free: bytes(Math.min(...cards.map(c => c.memoryFree))),
  })
  return named(numbers(cards), what)
}

// ---------------------------------------------------------------------------
// The last wish, so that the next form starts with it

const KEY = 'monitor-card-wish'

/** Null before the first request. */
export function lastWish(): CardWish | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CardWish
    return saved && Array.isArray(saved.servers) ? saved : null
  } catch {
    return null
  }
}

export function rememberWish(wish: CardWish): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(wish))
  } catch {
    // Only a convenience.
  }
}
