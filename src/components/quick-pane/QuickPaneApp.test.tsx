import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { emit } from '@tauri-apps/api/event'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { commands } from '@/lib/tauri-bindings'
import QuickPaneApp from './QuickPaneApp'

type FocusHandler = (event: { payload: boolean }) => Promise<void>
const win = vi.hoisted(() => ({ onFocus: null as FocusHandler | null }))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onFocusChanged: (handler: FocusHandler) => {
      win.onFocus = handler
      return Promise.resolve(() => undefined)
    },
  }),
}))

const ok = { status: 'ok', data: null }
const createTask = vi.fn().mockResolvedValue(ok)
const createIdea = vi.fn().mockResolvedValue(ok)
Object.assign(commands, {
  createTask,
  createIdea,
  dismissQuickPane: vi.fn().mockResolvedValue(ok),
})

beforeEach(() => {
  vi.clearAllMocks()
  render(<QuickPaneApp />)
})

it('adds a task unless told otherwise', async () => {
  await userEvent.type(screen.getByRole('textbox'), 'Call Ann{Enter}')
  expect(createTask).toHaveBeenCalledWith('Call Ann', 'MyDay')
  expect(createIdea).not.toHaveBeenCalled()
})

it('switches to an idea with Tab, mid-sentence, and tells other windows', async () => {
  await userEvent.type(screen.getByRole('textbox'), 'Sparse')
  await userEvent.tab()
  expect(screen.getByRole('radio', { name: 'Idea' })).toBeChecked()
  await userEvent.keyboard(' attention{Enter}')
  expect(createIdea).toHaveBeenCalledWith('Sparse attention')
  expect(createTask).not.toHaveBeenCalled()
  expect(emit).toHaveBeenCalledWith('tasks-changed')
})

it('is back on Task the next time it opens', async () => {
  await userEvent.click(screen.getByRole('radio', { name: 'Idea' }))
  expect(screen.getByRole('textbox')).toHaveFocus()
  await act(async () => win.onFocus?.({ payload: false }))
  expect(screen.getByRole('radio', { name: 'Task' })).toBeChecked()
})
