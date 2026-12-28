import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { CopyButton } from './CopyButton'

vi.mock('@tauri-apps/plugin-clipboard-manager', () => ({ writeText: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(writeText).mockReset().mockResolvedValue(undefined)
})
afterEach(() => void vi.useRealTimers())

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const press = async () => {
  fireEvent.click(screen.getByRole('button'))
  await pass(0)
}

it('copies the exact text and shows a check for two seconds from the last click', async () => {
  const onRow = vi.fn()
  render(
    <div onClick={onRow}>
      <CopyButton value=" https://doi.org/10.1/x" label="Copy DOI" />
    </div>
  )
  await press()
  expect(writeText).toHaveBeenLastCalledWith(' https://doi.org/10.1/x')
  expect(screen.getByRole('status')).toHaveTextContent('Copied')
  expect(screen.getByRole('button')).toHaveAttribute('data-tip', 'Copied')
  await pass(1500)
  await press()
  await pass(1900)
  expect(screen.getByRole('status')).toHaveTextContent('Copied')
  await pass(200)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  expect(onRow).not.toHaveBeenCalled()
})

it('says why it failed, without a check', async () => {
  const error = vi.spyOn(toast, 'error')
  vi.mocked(writeText).mockRejectedValue(new Error('locked'))
  render(<CopyButton value="1" label="Copy" />)
  await press()
  expect(error).toHaveBeenCalledWith('Not copied: Locked')
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

it('leaves no timer when it goes away', async () => {
  const { unmount } = render(<CopyButton value="1" label="Copy" />)
  const before = vi.getTimerCount()
  await press()
  unmount()
  expect(vi.getTimerCount()).toBeLessThanOrEqual(before)
})
