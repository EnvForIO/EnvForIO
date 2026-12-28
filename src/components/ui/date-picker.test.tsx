import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@/test/test-utils'
import { Dialog, DialogContent, DialogTitle } from './dialog'
import { DatePicker } from './date-picker'

describe('DatePicker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 26))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('goes from December on to January and picks a day there', () => {
    const onChange = vi.fn()
    render(<DatePicker onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pick a day' }))
    fireEvent.click(screen.getByRole('button', { name: /next month/i }))
    fireEvent.click(screen.getByRole('button', { name: /January 15th, 2027/ }))
    expect(onChange).toHaveBeenCalledWith(new Date(2027, 0, 15))
  })

  it('lists the years up to ten years ahead', () => {
    render(<DatePicker />)
    fireEvent.click(screen.getByRole('button', { name: 'Pick a day' }))
    const years = screen.getByRole('combobox', { name: /year/i })
    expect(years.lastElementChild).toHaveTextContent('2036')
  })

  it('picks near days from the day it is planning for', async () => {
    const onChange = vi.fn()
    render(<DatePicker value={new Date(2026, 10, 20)} onChange={onChange} />)
    // The mocked planning day is Thursday 2026-11-19, not the clock's day.
    fireEvent.click(await screen.findByRole('button', { name: 'Tomorrow' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next Monday' }))
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 10, 23))
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('starts weeks on Monday', () => {
    render(<DatePicker />)
    fireEvent.click(screen.getByRole('button', { name: 'Pick a day' }))
    const [first] = screen.getAllByRole('columnheader', { hidden: true })
    expect(first).toHaveTextContent('Mo')
  })

  it('opens on the month of the chosen date', () => {
    render(<DatePicker value={new Date(2027, 5, 10)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Jun 10' }))
    expect(screen.getByRole('grid')).toHaveAccessibleName('June 2027')
  })

  // The mocked planning day is Thursday 2026-11-19.
  const openIt = async (onChange: (d: Date | undefined) => void) => {
    render(
      <>
        <DatePicker value={new Date(2026, 10, 20)} onChange={onChange} />
        <button>outside</button>
      </>
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Tomorrow' }))
    return screen.getByRole('textbox', { name: 'Type a day' })
  }
  const type = (field: HTMLElement, value: string) =>
    fireEvent.change(field, { target: { value } })
  const enter = (field: HTMLElement, more = {}) =>
    fireEvent.keyDown(field, { key: 'Enter', ...more })

  it('takes a typed day: says it in full, goes there, saves it once', async () => {
    const onChange = vi.fn()
    const field = await openIt(onChange)
    expect(field).toHaveFocus()
    type(field, 'jan 15')
    expect(screen.getByText('Friday, January 15, 2027')).toBeInTheDocument()
    expect(screen.getByRole('grid')).toHaveAccessibleName('January 2027')
    enter(field, { isComposing: true, keyCode: 229 })
    expect(onChange).not.toHaveBeenCalled()
    enter(field)
    expect(onChange.mock.calls).toEqual([[new Date(2027, 0, 15)]])
    expect(field).not.toBeInTheDocument()
  })

  it('keeps what it cannot read, and says so on Enter only', async () => {
    const onChange = vi.fn()
    const field = await openIt(onChange)
    type(field, '1/2')
    expect(screen.queryByText(/Not a date/)).toBeNull()
    enter(field)
    expect(screen.getByText(/Not a date/)).toBeInTheDocument()
    expect(field).toHaveValue('1/2')
    expect(field).toBeInvalid()
    type(field, '1/')
    expect(field).toBeValid()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('saves nothing for the same day, Escape or an empty field', async () => {
    const onChange = vi.fn()
    const field = await openIt(onChange)
    type(field, 'tom')
    enter(field)
    const again = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }))
      return screen.getByRole('textbox', { name: 'Type a day' })
    }
    enter(again())
    const third = again()
    type(third, 'fri')
    fireEvent.keyDown(third, { key: 'Escape' })
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }))
    fireEvent.click(screen.getByRole('button', { name: /November 20th, 2026/ }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('saves a typed day on Tab', async () => {
    const onChange = vi.fn()
    const field = await openIt(onChange)
    type(field, '+3')
    fireEvent.keyDown(field, { key: 'Tab' })
    expect(onChange.mock.calls).toEqual([[new Date(2026, 10, 22)]])
  })

  it('opens with the character typed on the closed field', async () => {
    render(<DatePicker value={new Date(2026, 10, 20)} />)
    const button = await screen.findByRole('button', { name: 'Tomorrow' })
    fireEvent.keyDown(button, { key: 'j' })
    expect(screen.getByRole('textbox')).toHaveValue('j')
  })

  it('closes alone on Escape, not the dialog around it', async () => {
    const close = vi.fn()
    render(
      <Dialog open onOpenChange={close}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Project</DialogTitle>
          <DatePicker value={new Date(2026, 10, 20)} />
        </DialogContent>
      </Dialog>
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Tomorrow' }))
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(close).not.toHaveBeenCalled()
  })

  it('goes between the field and the calendar with the arrows', async () => {
    const field = await openIt(vi.fn())
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    const day = document.activeElement as HTMLElement
    expect(day).toHaveAccessibleName(/November 20th, 2026/)
    const [first] = screen.getAllByRole('gridcell')
    fireEvent.keyDown(first?.firstElementChild as Element, { key: 'ArrowUp' })
    expect(field).toHaveFocus()
  })
})
