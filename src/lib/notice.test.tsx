import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NoticeClock } from '@/components/NoticeClock'
import { Toaster } from '@/components/ui/sonner'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { notice, withShortName } from './notice'

beforeEach(() => {
  vi.useFakeTimers()
  render(
    <>
      <button>before</button>
      <NoticeClock />
      <Toaster />
    </>
  )
})
afterEach(async () => {
  fireEvent.focus(window)
  fireEvent.pointerOver(document.body)
  toast.dismiss()
  await pass(1000)
  vi.useRealTimers()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const say = async (text: string, options?: Parameters<typeof notice>[1]) => {
  act(() => notice(text, options))
  await pass(0)
}
const isShown = (text: string) =>
  toast.getToasts().some(t => 'title' in t && t.title === text)

it('does not run while another window is in front', async () => {
  await say('Deleted')
  await pass(4_000)
  fireEvent.blur(window)
  await pass(60_000)
  expect(isShown('Deleted')).toBe(true)
  fireEvent.focus(window)
  await pass(5_900)
  expect(isShown('Deleted')).toBe(true)
  await pass(200)
  expect(isShown('Deleted')).toBe(false)
})

it('leaves three seconds to read it after coming back', async () => {
  await say('Deleted')
  await pass(9_000)
  fireEvent.blur(window)
  fireEvent.focus(window)
  await pass(2_900)
  expect(isShown('Deleted')).toBe(true)
  await pass(200)
  expect(isShown('Deleted')).toBe(false)
})

it('waits for the last of two holds', async () => {
  fireEvent.blur(window)
  await say('Deleted')
  fireEvent.pointerOver(screen.getByText('Deleted'))
  fireEvent.focus(window)
  await pass(20_000)
  expect(isShown('Deleted')).toBe(true)
  fireEvent.pointerOver(document.body)
  await pass(10_100)
  expect(isShown('Deleted')).toBe(false)
})

it('has one message for an id, with its time from the start', async () => {
  await say('Done: a', { id: 'done' })
  await pass(8_000)
  await say('Done: b', { id: 'done' })
  expect(isShown('Done: a')).toBe(false)
  await pass(9_900)
  expect(isShown('Done: b')).toBe(true)
  await pass(200)
  expect(isShown('Done: b')).toBe(false)
})

it('starts the time of a message behind others when it comes to the front', async () => {
  for (const text of ['first', 'second', 'third', 'fourth']) await say(text)
  await pass(10_100)
  expect(isShown('first')).toBe(true)
  expect(isShown('second')).toBe(false)
  await pass(9_800)
  expect(isShown('first')).toBe(true)
  await pass(400)
  expect(isShown('first')).toBe(false)
})

it('leaves no clock behind once it is answered or dismissed', async () => {
  const undo = vi.fn()
  await say('Deleted', { action: { label: 'Undo', onClick: undo } })
  fireEvent.click(screen.getByText('Undo'))
  expect(undo).toHaveBeenCalledOnce()
  const dismiss = vi.spyOn(toast, 'dismiss')
  await pass(20_000)
  expect(dismiss).not.toHaveBeenCalled()

  await say('Moved')
  screen.getByText('before').focus()
  const message = screen.getByText('Moved').closest('li') as HTMLElement
  act(() => message.focus())
  fireEvent.keyDown(message, { key: 'Escape' })
  expect(isShown('Moved')).toBe(false)
  expect(screen.getByText('before')).toHaveFocus()
  await pass(20_000)
  expect(dismiss).toHaveBeenCalledOnce() // the Escape
})

it('cuts a long name, not what happened to it', () => {
  const name = 'A very long talk that somebody pasted from a grant proposal'
  expect(withShortName(`“${name}” is a task now`)).toBe(
    '“A very long talk that somebody paste…” is a task now'
  )
  expect(withShortName('“Seminar” is a task now')).toBe(
    '“Seminar” is a task now'
  )
})
