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
const addTask = vi.fn().mockResolvedValue(ok)
const createIdea = vi.fn().mockResolvedValue(ok)
Object.assign(commands, {
  addTask,
  createIdea,
  getToday: vi.fn().mockResolvedValue('2026-01-05'), // a Monday
  dismissQuickPane: vi.fn().mockResolvedValue(ok),
})

beforeEach(() => {
  vi.clearAllMocks()
  render(<QuickPaneApp />)
})

it('adds a task unless told otherwise, and reads its day and estimate', async () => {
  await userEvent.type(
    screen.getByRole('textbox'),
    'Send draft due fri 2h{Enter}'
  )
  expect(addTask).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Send draft',
      view: 'MyDay',
      dueDate: '2026-01-09',
      estimate: '2h',
    })
  )
  expect(createIdea).not.toHaveBeenCalled()
})

it('switches to an idea with Tab, mid-sentence, and tells other windows', async () => {
  await userEvent.type(screen.getByRole('textbox'), 'Sparse')
  await userEvent.tab()
  expect(screen.getByRole('radio', { name: 'Idea' })).toBeChecked()
  await userEvent.keyboard(' attention{Enter}')
  expect(createIdea).toHaveBeenCalledWith('Sparse attention')
  expect(addTask).not.toHaveBeenCalled()
  expect(emit).toHaveBeenCalledWith('tasks-changed')
})

it('is back on Task the next time it opens', async () => {
  await userEvent.click(screen.getByRole('radio', { name: 'Idea' }))
  expect(screen.getByRole('textbox')).toHaveFocus()
  await act(async () => win.onFocus?.({ payload: false }))
  expect(screen.getByRole('radio', { name: 'Task' })).toBeChecked()
})

it('keeps an unsent idea an idea', async () => {
  await userEvent.type(screen.getByRole('textbox'), 'Half an idea')
  await userEvent.tab()
  await userEvent.keyboard('{Escape}')
  await act(async () => win.onFocus?.({ payload: false }))
  await act(async () => win.onFocus?.({ payload: true }))
  expect(screen.getByRole('textbox')).toHaveValue('Half an idea')
  expect(screen.getByRole('radio', { name: 'Idea' })).toBeChecked()
})

it.each([
  ['refuses', () => ({ status: 'error', error: { message: 'disk is full' } })],
  ['fails', () => Promise.reject(new Error('disk is full'))],
])('stays open and says why when saving %s', async (_, answer) => {
  addTask.mockImplementationOnce(answer)
  await userEvent.type(screen.getByRole('textbox'), 'Call Ann{Enter}')
  expect(screen.getByRole('alert')).toHaveTextContent('Disk is full')
  expect(screen.getByRole('textbox')).toHaveValue('Call Ann')
  expect(commands.dismissQuickPane).not.toHaveBeenCalled()

  await userEvent.type(screen.getByRole('textbox'), '{Enter}')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(commands.dismissQuickPane).toHaveBeenCalled()
})

it('keeps the cursor in the text when the chosen option is clicked', async () => {
  await userEvent.type(screen.getByRole('textbox'), 'Call')
  await userEvent.click(screen.getByText('Task'))
  await userEvent.keyboard(' Ann')
  expect(screen.getByRole('textbox')).toHaveValue('Call Ann')
})

it('switches with Tab before anything is typed or clicked', async () => {
  await userEvent.tab()
  expect(screen.getByRole('radio', { name: 'Idea' })).toBeChecked()
  expect(screen.getByRole('textbox')).toHaveFocus()
})

it('is back on Task after saving an idea, without a focus event', async () => {
  await userEvent.tab()
  await userEvent.type(screen.getByRole('textbox'), 'Sparse{Enter}')
  expect(createIdea).toHaveBeenCalled()
  expect(screen.getByRole('radio', { name: 'Task' })).toBeChecked()
})
