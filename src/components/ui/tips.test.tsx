import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { IconButton } from '@/components/IconButton'
import { Button } from './button'
import { Dialog, DialogContent, DialogTitle } from './dialog'
import { place } from './floating'
import { Tips } from './tips'

// jsdom has no layout: a text is as wide as this says.
let isWide = false
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() =>
    isWide ? 200 : 100
  )
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(100)
})
afterEach(() => {
  isWide = false
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const shown = () => document.querySelector('[role="tooltip"]')

it('waits for the first tip and shows the next one without delay', () => {
  render(
    <>
      <IconButton label="Star" keys="S" />
      <Button size="icon" title="Delete" />
      <Tips />
    </>
  )
  fireEvent.pointerOver(screen.getByRole('button', { name: 'Star' }))
  pass(399)
  expect(shown()).toBeNull()
  pass(1)
  expect(shown()).toHaveTextContent('StarS')
  fireEvent.pointerOver(screen.getByRole('button', { name: 'Delete' }))
  pass(0)
  expect(shown()).toHaveTextContent('Delete')
  fireEvent.pointerOver(document.body)
  pass(0)
  expect(shown()).toBeNull()
})

it('describes a control only with what its name does not say', () => {
  render(
    <>
      <IconButton label="Star" />
      <Button whyDisabled="Subtasks move with their task">Project</Button>
      <Tips />
    </>
  )
  const star = screen.getByRole('button', { name: 'Star' })
  fireEvent.keyDown(document.body, { key: 'Tab' })
  act(() => star.focus())
  expect(shown()).toHaveTextContent('Star')
  expect(star).not.toHaveAttribute('aria-describedby')
  const project = screen.getByRole('button', { name: 'Project' })
  act(() => project.focus())
  expect(project).toHaveAccessibleDescription('Subtasks move with their task')
  expect(project).toHaveAttribute('aria-disabled', 'true')
})

it('does not show for a focus that is given back', () => {
  render(
    <>
      <IconButton label="More" />
      <Tips />
    </>
  )
  fireEvent.keyDown(document.body, { key: 'Escape' })
  act(() => screen.getByRole('button').focus())
  pass(1000)
  expect(shown()).toBeNull()
})

it('shows a text that is cut off, and none that fits', () => {
  render(
    <>
      <p className="truncate">A very long title</p>
      <button data-tip="Rename">
        <span className="truncate">Inside a control</span>
      </button>
      <Tips />
    </>
  )
  const text = screen.getByText('A very long title')
  fireEvent.pointerOver(text)
  pass(500)
  expect(shown()).toBeNull()
  fireEvent.pointerOver(document.body)
  isWide = true
  fireEvent.pointerOver(text)
  pass(499)
  expect(shown()).toBeNull()
  pass(1)
  expect(shown()).toHaveTextContent('A very long title')
  fireEvent.scroll(document.body)
  expect(shown()).toBeNull()
  // A control's own tip goes first.
  fireEvent.pointerOver(screen.getByText('Inside a control'))
  pass(500)
  expect(shown()).toHaveTextContent('Rename')
})

it('shows the cut title of a row the keyboard reaches', () => {
  isWide = true
  render(
    <>
      <div role="button" tabIndex={0}>
        <span className="truncate" data-tip-on-focus>
          Long
        </span>
      </div>
      <Tips />
    </>
  )
  fireEvent.keyDown(document.body, { key: 'ArrowDown' })
  act(() => screen.getByRole('button').focus())
  pass(500)
  expect(shown()).toHaveTextContent('Long')
})

function InDialog() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Edit</DialogTitle>
          <IconButton label="Star" />
        </DialogContent>
      </Dialog>
      <Tips />
    </>
  )
}

it('takes the first Escape in a dialog, and leaves it the second', () => {
  render(<InDialog />)
  const star = screen.getByRole('button', { name: 'Star' })
  fireEvent.pointerOver(star)
  pass(400)
  expect(shown()).not.toBeNull()
  fireEvent.keyDown(star, { key: 'Escape' })
  expect(shown()).toBeNull()
  expect(screen.getByText('Edit')).toBeInTheDocument()
  fireEvent.keyDown(star, { key: 'Escape' })
  pass(1000)
  expect(screen.queryByText('Edit')).toBeNull()
})

it('goes when its control leaves the page', async () => {
  const { rerender } = render(
    <>
      <IconButton label="Star" />
      <Tips />
    </>
  )
  fireEvent.pointerOver(screen.getByRole('button'))
  pass(400)
  rerender(<Tips />)
  await act(() => Promise.resolve())
  expect(shown()).toBeNull()
})

it('stays inside the window, above where there is no room below', () => {
  const room = { width: 1000, height: 700 }
  const size = { width: 200, height: 40 }
  const at = (left: number, top: number) =>
    place({ left, top, bottom: top + 20, width: 20 }, size, room, 6, 'center')
  expect(at(500, 100)).toEqual({ left: 410, top: 126 })
  expect(at(990, 680)).toEqual({ left: 792, top: 634 })
  expect(at(0, 0)).toEqual({ left: 8, top: 26 })
})
