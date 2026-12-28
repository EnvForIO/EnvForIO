import { fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { commands, type ShortcutProblem } from '@/lib/tauri-bindings'
import { render, screen, waitFor } from '@/test/test-utils'
import { QuickPaneShortcut } from './QuickPaneShortcut'

const getProblem = vi.fn<() => Promise<ShortcutProblem | null>>()
const update = vi.fn()
Object.assign(commands, {
  getDefaultQuickPaneShortcut: vi.fn().mockResolvedValue('CommandOrControl+F9'),
  getQuickPaneShortcutProblem: getProblem,
  updateQuickPaneShortcut: update,
})

beforeEach(() => {
  vi.clearAllMocks()
  getProblem.mockResolvedValue(null)
  update.mockResolvedValue({ status: 'ok', data: null })
})

async function pick(code: string) {
  await waitFor(() =>
    expect(screen.getByRole('button')).toHaveAttribute('tabindex', '0')
  )
  await userEvent.click(screen.getByRole('button'))
  fireEvent.keyDown(window, { code, key: code, ctrlKey: true })
  fireEvent.keyUp(window, { code, key: code, ctrlKey: true })
}

it('says when another program holds the shortcut, until one works', async () => {
  getProblem.mockResolvedValueOnce('taken')
  render(<QuickPaneShortcut />)
  expect(await screen.findByRole('status')).toHaveTextContent(
    /another program already uses this shortcut/i
  )
  await pick('F8')
  await waitFor(() =>
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  )
  expect(commands.savePreferences).toHaveBeenCalledWith(
    expect.objectContaining({ quick_pane_shortcut: 'CommandOrControl+F8' })
  )
})

it('keeps the old shortcut and says why when the new one is taken', async () => {
  update.mockResolvedValueOnce({ status: 'error', error: 'taken' })
  render(<QuickPaneShortcut />)
  await pick('F8')
  expect(await screen.findByRole('status')).toHaveTextContent(
    /another program already uses .*F8/i
  )
  expect(commands.savePreferences).not.toHaveBeenCalled()
})
