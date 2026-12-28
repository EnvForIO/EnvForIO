import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useGlide } from './use-glide'

const ROW = 30 // px

function List({ ids, of = 'all' }: { ids: string[]; of?: string }) {
  const list = useGlide<HTMLDivElement>(of)
  return (
    <div ref={list} data-testid="list">
      {ids.map(id => (
        <div key={id} data-glide={id} />
      ))}
    </div>
  )
}

const animate = vi.fn()
let progress: number | null = null
let reduced = false
let start = 0 // of the animations since the last change

beforeEach(() => {
  vi.useFakeTimers()
  progress = null
  reduced = false
  start = 0
  animate.mockReset().mockImplementation(() => ({
    cancel: vi.fn(),
    effect: { getComputedTiming: () => ({ progress }) },
  }))
  // jsdom has no layout: a row stands under those before it, and as far off
  // as an animation that is under way has it.
  Element.prototype.animate = function (...args: unknown[]) {
    return animate(this, ...args) as Animation
  }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const at = this.hasAttribute('data-glide')
        ? [...(this.parentElement?.children ?? [])].indexOf(this)
        : 0
      const top = at * ROW + drawn(this)
      return { top, bottom: top + ROW } as DOMRect
    }
  )
  vi.spyOn(window, 'matchMedia').mockImplementation(
    () => ({ matches: reduced }) as MediaQueryList
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The offset of the animation a row has now. */
const drawn = (row: Element) => {
  const last = animate.mock.calls.filter(([el]) => el === row).at(-1)
  const by = /translateY\((.*)px\)/.exec(last?.[1][0].transform ?? '')?.[1]
  return progress === null || by === undefined ? 0 : Number(by) * (1 - progress)
}
/** What moved, and from where. */
const moves = () =>
  animate.mock.calls
    .slice(start)
    .map(([row, [from]]) => [row.dataset.glide, from.transform ?? 'fade'])

async function show(first: React.ReactElement) {
  const { rerender } = render(first)
  await act(() => vi.advanceTimersByTimeAsync(500))
  return async (next: React.ReactElement) => {
    start = animate.mock.calls.length
    rerender(next)
    await act(() => Promise.resolve())
  }
}

it('moves only the rows below one that goes, and fades a new one in', async () => {
  const change = await show(<List ids={['a', 'b', 'c', 'd']} />)
  expect(moves()).toEqual([])
  await change(<List ids={['a', 'c', 'd']} />)
  expect(moves()).toEqual([
    ['c', 'translateY(30px)'],
    ['d', 'translateY(30px)'],
  ])
  await change(<List ids={['new', 'a', 'c', 'd']} />)
  expect(moves()[0]).toEqual(['new', 'fade'])
  expect(moves()[1]).toEqual(['a', 'translateY(-30px)'])
})

it('moves nothing when other rows are listed', async () => {
  const change = await show(<List ids={['a', 'b', 'c']} />)
  await change(<List ids={['c', 'b']} of="done" />)
  expect(moves()).toEqual([])
})

it('moves nothing with reduced motion, or when most of a long list moves', async () => {
  const many = Array.from({ length: 60 }, (_, i) => String(i))
  vi.stubGlobal('innerHeight', 10_000)
  const change = await show(<List ids={many} />)
  await change(<List ids={many.slice(1)} />)
  expect(moves()).toEqual([])
  reduced = true
  await change(<List ids={many.slice(1, 3)} />)
  await change(<List ids={many.slice(2, 3)} />)
  expect(moves()).toEqual([])
  vi.unstubAllGlobals()
})

it('goes on from where a row is shown when the list changes on the way', async () => {
  const change = await show(<List ids={['a', 'b', 'c']} />)
  await change(<List ids={['b', 'c']} />)
  progress = 0.5 // 15 px to go
  await change(<List ids={['c']} />)
  expect(moves()).toEqual([['c', 'translateY(45px)']])
})
