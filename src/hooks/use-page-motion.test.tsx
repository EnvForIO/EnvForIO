import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useUIStore } from '@/store/ui-store'
import { pageOf, sideOf, usePageMotion } from './use-page-motion'

const ROWS = ['MyDay', 'calendar', 'research', 'monitor', 'project:4']
const animate = vi.fn()

/** The sidebar, and a page that may still wait for its data. */
function App({ isReady = true }: { isReady?: boolean }) {
  const page = useUIStore(pageOf)
  return (
    <>
      <aside className="app-sidebar">
        {ROWS.map(row => (
          <button
            key={row}
            className={row === page ? 'nav-item nav-item-on' : 'nav-item'}
          />
        ))}
      </aside>
      <main className="app-page">
        <Page isReady={isReady} />
      </main>
    </>
  )
}
function Page({ isReady }: { isReady: boolean }) {
  usePageMotion()
  return (
    <div className="pane">
      {isReady && <p />}
      <div data-still="" />
    </div>
  )
}

const ui = useUIStore.getState
const moved = () =>
  animate.mock.calls.map(([element, [from]]) => [
    element.tagName,
    from.transform,
  ])

beforeEach(() => {
  animate.mockReset()
  Element.prototype.animate = function (...args: unknown[]) {
    return animate(this, ...args) as Animation
  }
  useUIStore.setState(useUIStore.getInitialState())
})
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate')
})

it('moves what is in the blocks from where the page is in the sidebar', () => {
  render(<App />)
  act(() => ui().openPage('monitor'))
  act(() => ui().openPage('calendar'))
  act(() => ui().selectProject(4))
  act(() => ui().selectTask(1)) // the same page
  expect(moved()).toEqual([
    ['P', 'translateY(8px)'],
    ['P', 'translateY(-8px)'],
    ['P', 'translateY(8px)'],
  ])
})

it('moves a page that comes a moment later', async () => {
  const { rerender } = render(<App isReady={false} />)
  act(() => ui().openPage('monitor'))
  expect(moved()).toEqual([])
  rerender(<App />)
  await vi.waitFor(() => expect(moved()).toHaveLength(1))
})

it('goes sideways between tabs, and leaves the maps alone', () => {
  const at = (page: string, row = 4) => ({ page, row })
  expect(sideOf(at('ideas'), at('papers'))).toBe('end')
  expect(sideOf(at('papers'), at('research'))).toBe('start')
  expect(sideOf(at('stats', 9), at('ideas'))).toBe('above')
  expect(sideOf(at('papers'), at('paperMap'))).toBeNull()
  expect(sideOf(at('noteGraph', 5), at('notes', 5))).toBe('above')
})
