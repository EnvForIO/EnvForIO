import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NoticeClock } from '@/components/NoticeClock'
import { Toaster } from '@/components/ui/sonner'
import { act, fireEvent, render, screen } from '@/test/test-utils'

beforeEach(() => {
  vi.useFakeTimers()
  render(
    <>
      <button>before</button>
      <button>opened</button>
      <NoticeClock />
      <Toaster />
    </>
  )
})
afterEach(async () => {
  toast.dismiss()
  await pass(1000)
  vi.useRealTimers()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const at = (name: string) => screen.getByText(name)
const say = async (onClick: () => void = () => undefined) => {
  act(
    () => void toast('Moved', { id: 'x', action: { label: 'Undo', onClick } })
  )
  await pass(0)
}
const focus = (element: HTMLElement) => act(() => element.focus())

it('does not take the focus by mouse', async () => {
  await say()
  focus(at('before'))
  // False: the page was told not to move the focus.
  expect(fireEvent.mouseDown(at('Undo'))).toBe(false)
  expect(fireEvent.mouseDown(at('Moved'))).toBe(true) // its text can be picked
})

it('gives it back before the button does anything, and once it is gone', async () => {
  let during: Element | null = null
  await say(() => void (during = document.activeElement))
  focus(at('before'))
  focus(at('Undo'))
  fireEvent.click(at('Undo'))
  expect(during).toBe(at('before'))
  await pass(1000)
  expect(at('before')).toHaveFocus()
})

it('leaves it to what the button opens', async () => {
  await say(() => at('opened').focus())
  focus(at('before'))
  focus(at('Undo'))
  fireEvent.click(at('Undo'))
  await pass(1000)
  expect(at('opened')).toHaveFocus()
})

it('gives it back when the message goes by itself, among others too', async () => {
  await say()
  act(() => void toast('Another', { duration: Infinity }))
  await pass(0)
  focus(at('before'))
  focus(at('Undo'))
  act(() => void toast.dismiss('x'))
  await pass(1000)
  expect(at('before')).toHaveFocus()
  expect(screen.getByText('Another')).toBeInTheDocument()
})

it('keeps the way back while another window is in front', async () => {
  await say()
  focus(at('before'))
  focus(at('Undo'))
  fireEvent.focusOut(at('Undo'), { relatedTarget: null })
  fireEvent.focusIn(at('Undo'), { relatedTarget: null })
  act(() => void toast.dismiss('x'))
  await pass(1000)
  expect(at('before')).toHaveFocus()
})

it('does not give it to what is not in sight any more', async () => {
  await say()
  focus(at('before'))
  focus(at('Undo'))
  at('before').toggleAttribute('inert', true)
  const back = vi.spyOn(at('before'), 'focus')
  fireEvent.keyDown(at('Undo'), { key: 'Escape' })
  expect(at('Undo')).not.toHaveFocus()
  expect(back).toHaveBeenCalledTimes(1) // sonner's own, which the browser drops
})
