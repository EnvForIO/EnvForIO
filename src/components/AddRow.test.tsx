/**
 * The shared "add" row: Enter adds, other keys do not, and extra fields show.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AddRow } from './AddRow'

describe('AddRow', () => {
  it('reports typing, and adds on Enter only', () => {
    const onChange = vi.fn()
    const onAdd = vi.fn()
    render(
      <AddRow value="" onChange={onChange} onAdd={onAdd} placeholder="Add" />
    )
    const input = screen.getByRole('textbox', { name: 'Add' })
    fireEvent.change(input, { target: { value: 'Read' } })
    expect(onChange).toHaveBeenCalledWith('Read')
    fireEvent.keyDown(input, { key: 'a' })
    expect(onAdd).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onAdd).toHaveBeenCalledOnce()
  })

  it('shows extra fields beside the title', () => {
    render(
      <AddRow value="" onChange={vi.fn()} onAdd={vi.fn()} placeholder="Add">
        <input aria-label="Estimate" />
      </AddRow>
    )
    expect(screen.getByRole('textbox', { name: 'Estimate' })).toBeVisible()
  })
})
