import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { NoteTextFields } from '@/components/note-look/NoteTextFields'
import { NORMAL } from '@/lib/note-text'
import {
  commands,
  type AppPreferences,
  type OwnCss,
} from '@/lib/tauri-bindings'
import { OwnCssSettings } from './OwnCssSettings'
import { PaletteChoice } from './PaletteChoice'

const show = (what: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>{what}</QueryClientProvider>
  )
const saved = () => vi.mocked(commands.savePreferences).mock.calls

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(commands.loadPreferences).mockResolvedValue({
    status: 'ok',
    data: {
      theme: 'light',
      palette: 'plum',
      note_text: NORMAL,
    } as AppPreferences,
  })
})

it('shows a chosen palette at once and keeps it', async () => {
  show(<PaletteChoice />)
  const plum = screen.getByRole('radio', { name: 'Plum' })
  await waitFor(() => expect(plum).toBeChecked())
  fireEvent.click(screen.getByRole('radio', { name: 'Linen' }))
  expect(document.documentElement.dataset.palette).toBe('linen')
  await waitFor(() => expect(saved()).toHaveLength(1))
  expect(saved()[0]?.[0]).toMatchObject({ palette: 'linen', theme: 'light' })
})

it('counts every quick step of the size, and saves once', async () => {
  show(<NoteTextFields />)
  await waitFor(() => expect(commands.loadPreferences).toHaveBeenCalled())
  await screen.findByText('17 px')
  await new Promise(done => setTimeout(done, 20)) // the preferences are there
  const larger = screen.getByRole('button', { name: 'Larger' })
  for (let i = 0; i < 9; i++) fireEvent.click(larger)
  await screen.findByText('22 px') // the largest
  await waitFor(() => expect(saved()).toHaveLength(1))
  expect(saved()[0]?.[0].note_text).toEqual({ ...NORMAL, size: 22 })
})

it('says what is wrong with the CSS, and in which line', async () => {
  const css: OwnCss = {
    isOn: false,
    css: null,
    stamp: null,
    leftOut: null,
    readAt: null,
    trouble: {
      key: 'look.css.wrong.brace',
      values: { line: '7' },
      words: {},
    },
    folder: 'C:\\css',
  }
  const turnOwnCss = vi.fn().mockResolvedValue({ status: 'ok', data: null })
  Object.assign(commands, {
    getOwnCss: vi.fn().mockResolvedValue(css),
    turnOwnCss,
  })
  show(<OwnCssSettings />)
  await screen.findByText(/The \{ in line 7 is never closed/)
  expect(screen.getByRole('switch')).not.toBeChecked()
  fireEvent.click(screen.getByRole('switch'))
  await waitFor(() => expect(turnOwnCss).toHaveBeenLastCalledWith(true))
  fireEvent.click(screen.getByRole('button', { name: 'Leave it off' }))
  await waitFor(() => expect(turnOwnCss).toHaveBeenLastCalledWith(false))
})
