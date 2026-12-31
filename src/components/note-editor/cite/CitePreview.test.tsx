/** The card on a citation, and "Choose the paper". */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { queryClient } from '@/lib/query-client'
import { commands, type Citation, type CitedPaper } from '@/lib/tauri-bindings'
import { findNoteEditor } from '@/test/note-editor'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'

const PAPER: CitedPaper = {
  key: 'rivera2025silence',
  reference: 'paper:zotero:AAAA1111',
  title: 'Silence as a signal',
  authors: ['Maya Rivera'],
  wholeNames: [],
  year: 2025,
  venue: 'JAIR',
}
const ok = <T,>(data: T) => ({ status: 'ok' as const, data })

vi.mock('@/lib/tauri-bindings', async original => ({
  ...(await original<object>()),
  commands: {
    getCitations: vi.fn(),
    suggestCitations: vi.fn(),
    keepCitationKeys: vi.fn(),
    citePaper: vi.fn(),
    followNoteLink: vi.fn(),
    getZoteroItem: vi.fn(),
    getPaper: vi.fn(),
  },
}))

beforeEach(() => {
  queryClient.clear()
  vi.clearAllMocks()
  const read = (key: string): Citation => ({
    key,
    paper: key === PAPER.key ? PAPER : null,
    isUnsure: false,
    others: [],
    wasKnown: false,
  })
  vi.mocked(commands.getCitations).mockImplementation(keys =>
    Promise.resolve(ok(keys.map(read)))
  )
  vi.mocked(commands.suggestCitations).mockResolvedValue(
    ok({ papers: [PAPER], total: 1 })
  )
  vi.mocked(commands.keepCitationKeys).mockResolvedValue(ok(null))
  vi.mocked(commands.citePaper).mockResolvedValue(ok(null))
  vi.mocked(commands.followNoteLink).mockResolvedValue(ok({ type: 'Gone' }))
})
afterEach(() => void vi.useRealTimers())

async function show(saved: string) {
  render(
    <MarkdownNotes
      saved={saved}
      onSave={() => Promise.resolve(true)}
      placeholder=""
    />
  )
  const view = await findNoteEditor()
  act(() => view.contentDOM.blur())
  return view
}
const cited = (how = '') =>
  waitFor(() => {
    const found = document.querySelector(`.note-cited${how}`)
    if (!found) throw new Error('not drawn')
    return found
  })

it('shows the paper and opens it as a link to it would', async () => {
  await show('See [@rivera2025silence, p. 4].')
  await waitFor(async () =>
    expect(await cited()).toHaveTextContent('Rivera, 2025, p. 4')
  )
  fireEvent.pointerOver(await cited())
  expect(await screen.findByText('Cited here at p. 4')).toBeInTheDocument()
  const open = screen.getByRole('button', { name: 'Open the paper' })
  fireEvent.pointerDown(open) // must not close the card before the click
  fireEvent.click(open)
  await waitFor(() =>
    expect(commands.followNoteLink).toHaveBeenLastCalledWith(
      '',
      PAPER.reference
    )
  )
})

it('lets one choose the paper of a key that none has', async () => {
  const view = await show('See [@old2025x] and [@old2025x, p. 4].')
  fireEvent.pointerOver(await cited('-lost'))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Choose the paper' })
  )
  const field = screen.getByRole('textbox', { name: /Title, author/ })
  expect(field).toHaveValue('old 2025')
  // So that typing takes its place.
  expect(field).toHaveProperty('selectionStart', 0)
  expect(field).toHaveProperty('selectionEnd', 'old 2025'.length)
  await screen.findByRole('option', { name: /Silence as a signal/ })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(view.state.doc.toString()).toBe(
    'See [@rivera2025silence] and [@rivera2025silence, p. 4].'
  )
  expect(commands.citePaper).toHaveBeenCalledWith(PAPER.key, PAPER.reference)
})

it('offers to set one apart that other programs do not read', async () => {
  const view = await show('正如@rivera2025silence指出')
  await waitFor(async () =>
    expect(await cited()).toHaveTextContent('Rivera (2025)')
  )
  fireEvent.pointerOver(await cited())
  fireEvent.click(await screen.findByRole('button', { name: 'Set it apart' }))
  expect(view.state.doc.toString()).toBe('正如 @{rivera2025silence}指出')
})

it('shows the formula of an equation', async () => {
  await show('$$ y $$ {#eq:a}\n\nIn @eq:a we')
  fireEvent.pointerOver(await cited())
  expect(await screen.findByText('Equation (1), eq:a')).toBeInTheDocument()
})
