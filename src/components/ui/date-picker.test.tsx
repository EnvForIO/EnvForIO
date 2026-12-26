import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@/test/test-utils'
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
    fireEvent.click(screen.getByRole('button', { name: 'Select date' }))
    fireEvent.click(screen.getByRole('button', { name: /next month/i }))
    fireEvent.click(screen.getByRole('button', { name: /January 15th, 2027/ }))
    expect(onChange).toHaveBeenCalledWith(new Date(2027, 0, 15))
  })

  it('lists the years up to ten years ahead', () => {
    render(<DatePicker />)
    fireEvent.click(screen.getByRole('button', { name: 'Select date' }))
    const years = screen.getByRole('combobox', { name: /year/i })
    expect(years.lastElementChild).toHaveTextContent('2036')
  })

  it('opens on the month of the chosen date', () => {
    render(<DatePicker value={new Date(2027, 5, 10)} />)
    fireEvent.click(screen.getByRole('button', { name: /Jun 10, 2027/ }))
    expect(screen.getByRole('grid')).toHaveAccessibleName('June 2027')
  })
})
