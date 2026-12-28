import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { initializeCommandSystem } from '@/lib/commands'
import { commands, type FoundSentence } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { CommandPalette } from './CommandPalette'

Element.prototype.scrollIntoView = vi.fn() // not in jsdom, used by cmdk

vi.mock('@tauri-apps/plugin-clipboard-manager', () => ({
  writeText: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/tauri-bindings', async original => {
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  const real = await original<typeof Bindings>()
  return {
    ...real,
    commands: {
      ...real.commands,
      listProjects: ok([]),
      listPapers: ok([]),
      listLibrary: ok([]),
      listIdeas: ok([]),
      listItems: ok([
        { id: 1, title: 'Tune the threshold', doneAt: null, note: '' },
      ]),
      searchNotes: vi.fn().mockResolvedValue({ hits: [], total: 0 }),
      getRunningTimer: ok(null),
      getToday: vi.fn().mockResolvedValue('2026-12-28'),
      zoteroStatus: ok({ state: 'Ready', readAt: '2026-12-27T21:10:00Z' }),
      listPastJobs: ok([]),
      findSentences: vi.fn(),
      openPdfAt: ok(null),
      addTask: ok({ id: 3, title: 'x', projectId: null }),
    },
  }
})

const sentence: FoundSentence = {
  id: 'sentence 1',
  kind: 'Paper',
  sentence: [
    { text: 'One ', hit: false },
    { text: 'threshold', hit: true },
    { text: ' hurts small organs.', hit: false },
  ],
  before: 'It learns.',
  after: 'Then it stops.',
  title: 'Class thresholds',
  authors: ['Mia Lindqvist'],
  year: 2024,
  pageLabel: null,
  at: null,
  comment: '',
  library: '',
  isReference: false,
  ideas: [{ id: 6, title: 'Entropy weights' }],
  place: { type: 'pdf', pdf: 'PDFA1111', page: 4, annotation: null },
}
const none = { total: 0, best: [] }
const answer = (best: FoundSentence[]) => ({
  status: 'ok' as const,
  data: {
    highlighted: none,
    wrote: none,
    papers: { total: 214, best },
    butOne: false,
    papersReadAt: '2026-12-27T21:10:00Z',
  },
})
const find = vi.mocked(commands.findSentences)

initializeCommandSystem()

beforeEach(() => {
  vi.clearAllMocks()
  find.mockResolvedValue(answer([sentence]))
  useUIStore.setState({ commandPaletteOpen: true })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CommandPalette />
    </QueryClientProvider>
  )
})

const type = async (text: string) => {
  const user = userEvent.setup()
  await user.type(screen.getByRole('combobox'), text)
  return user
}
const rows = () => screen.getAllByRole('option').map(o => o.textContent)

it('lists sentences below what is found by name', async () => {
  await type('threshold')
  await screen.findByText('Lindqvist, 2024, PDF page 4')
  expect(rows()[0]).toMatch(/^Tune the threshold/)
  expect(rows()[1]).toMatch(/^One threshold hurts small organs/)
  expect(rows()[2]).toBe('Show more')
  expect(rows()[3]).toMatch(/^Add task/)
  expect(screen.getByText('214')).toBeInTheDocument()
})

it('shows the passage, copies it with its citation and opens its page', async () => {
  const user = await type('threshold organs')
  expect(await screen.findByText(/Then it stops/)).toBeInTheDocument()
  expect(screen.getByText('Entropy weights')).toBeInTheDocument()
  await user.keyboard('{Control>}c{/Control}')
  expect(writeText).toHaveBeenCalledWith(
    '“One threshold hurts small organs.” (Lindqvist, 2024, PDF p. 4)'
  )
  await user.keyboard('{Enter}')
  expect(commands.openPdfAt).toHaveBeenCalledWith('PDFA1111', 4, null)
  expect(useUIStore.getState().commandPaletteOpen).toBe(false)
})

it('waits with Enter for the answer to the last letter', async () => {
  type Answer = ReturnType<typeof answer>
  const waiting: ((found: Answer) => void)[] = []
  find.mockImplementation(() => new Promise(done => waiting.push(done)))
  const user = await type('zebra organs')
  await user.keyboard('{Enter}')
  expect(commands.addTask).not.toHaveBeenCalled()
  waiting.forEach(done => done(answer([sentence])))
  await waitFor(() => expect(commands.openPdfAt).toHaveBeenCalledOnce())
  expect(commands.addTask).not.toHaveBeenCalled()
})

it('adds a task with Ctrl+Enter, whatever is found', async () => {
  const user = await type('threshold organs')
  await screen.findByText(/Then it stops/)
  await user.keyboard('{Control>}{Enter}{/Control}')
  await waitFor(() => expect(commands.addTask).toHaveBeenCalledOnce())
  expect(commands.openPdfAt).not.toHaveBeenCalled()
})

it('lists a run once, with the sentence that has the words', async () => {
  vi.mocked(commands.listPastJobs).mockResolvedValue({
    status: 'ok',
    data: [{ id: 4, name: 'train.py', aim: 'Class run', date: '2026-12-27' }],
  } as unknown as Awaited<ReturnType<typeof commands.listPastJobs>>)
  find.mockResolvedValue(
    answer([
      {
        ...sentence,
        kind: 'Run',
        title: 'Class run',
        place: { type: 'run', id: 4, ended: true },
      },
    ])
  )
  await type('organs')
  await screen.findAllByText('Run, Class run') // also beside it
  expect(rows().filter(row => row?.includes('Class run'))).toHaveLength(1)
})
