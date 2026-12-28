import { afterEach, expect, it, vi } from 'vitest'
import { act, render, screen } from '@/test/test-utils'
import { useGrowing } from './use-growing'

function List({ name }: { name: string }) {
  const { count, end } = useGrowing(name, 100)
  return (
    <>
      <p>{count}</p>
      <div ref={end} />
    </>
  )
}

afterEach(() => vi.unstubAllGlobals())

it('grows at its end and starts small for another list', () => {
  let reach = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn()
      disconnect = vi.fn()
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        reach = vi.fn(() => seen([{ isIntersecting: true }]))
      }
    }
  )
  const { rerender } = render(<List name="Done" />)
  act(() => reach())
  act(() => reach())
  expect(screen.getByText('300')).toBeInTheDocument()
  rerender(<List name="All" />)
  expect(screen.getByText('100')).toBeInTheDocument()
})
