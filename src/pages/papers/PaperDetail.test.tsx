/**
 * Editing a paper: text saves when it loses focus and only if it changed,
 * each save sends the whole paper, and Undo brings back this very paper.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { commands, type Paper } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { findNoteEditor, writeNote } from '@/test/note-editor'
import { PaperDetail } from './PaperDetail'

waitForToastsToClose()

const paper: Paper = {
  id: 3,
  title: 'nnU-Net',
  authors: ['Fabian Isensee', 'Paul Jaeger'],
  year: 2021,
  venue: 'Nature Methods',
  kind: 'article',
  doi: '10.1038/s41592',
  arxivId: null,
  url: '',
  summary: 'It configures itself.',
  status: 'Read',
  notes: '',
  ideaCount: 1,
  createdAt: '',
  zoteroKey: null,
}

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      getPaper: vi.fn(),
      updatePaper: vi.fn(),
      deletePaper: ok(42),
      undo: ok({
        what: 'Delete paper',
        outcome: 'Back',
        titles: [],
        note: null,
        isRedo: false,
        undid: 42,
        back: 43,
      }),
      listLinkingNotes: ok([]),
      listPaperIdeas: ok([
        { ideaId: 7, title: 'Pseudo labels', relation: 'Baseline' },
      ]),
    },
  }
})

const lastSave = () => vi.mocked(commands.updatePaper).mock.lastCall
const onDeleted = vi.fn()

describe('PaperDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(commands.getPaper).mockResolvedValue({
      status: 'ok',
      data: paper,
    })
    vi.mocked(commands.updatePaper).mockResolvedValue({
      status: 'ok',
      data: paper,
    })
    render(
      <>
        <PaperDetail id={3} onDeleted={onDeleted} />
        <Toaster />
      </>
    )
  })

  it('saves authors as a list on blur, and only when they changed', async () => {
    const authors = await screen.findByRole('textbox', { name: 'Authors' })
    fireEvent.blur(authors)
    expect(commands.updatePaper).not.toHaveBeenCalled()
    fireEvent.change(authors, { target: { value: 'Ann Lee;\nBo Wang' } })
    fireEvent.blur(authors)
    await waitFor(() => expect(commands.updatePaper).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({
      title: 'nnU-Net',
      authors: ['Ann Lee', 'Bo Wang'],
      year: 2021,
    })
  })

  it('clears the year', async () => {
    const year = await screen.findByRole('textbox', { name: 'Year' })
    fireEvent.change(year, { target: { value: '' } })
    fireEvent.blur(year)
    await waitFor(() => expect(commands.updatePaper).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({ year: null })
  })

  it('says why a save failed', async () => {
    vi.mocked(commands.updatePaper).mockRejectedValueOnce(new Error('locked'))
    const venue = await screen.findByRole('textbox', { name: 'Venue' })
    fireEvent.change(venue, { target: { value: 'MedIA' } })
    fireEvent.blur(venue)
    expect(await screen.findByText(/Locked/)).toBeInTheDocument()
  })

  it('says so when the year is not one, and keeps it to be corrected', async () => {
    const year = await screen.findByRole('textbox', { name: 'Year' })
    fireEvent.change(year, { target: { value: '20x1' } })
    fireEvent.blur(year)
    expect(await screen.findByText(/Not a year/)).toBeInTheDocument()
    expect(year).toHaveValue('20x1')
    expect(commands.updatePaper).not.toHaveBeenCalled()
  })

  it('keeps both of two changes made at once', async () => {
    let stored = paper
    vi.mocked(commands.getPaper).mockImplementation(() =>
      Promise.resolve({ status: 'ok', data: stored })
    )
    vi.mocked(commands.updatePaper).mockImplementation((_, update) => {
      stored = { ...stored, ...update }
      return Promise.resolve({ status: 'ok', data: stored })
    })
    const venue = await screen.findByRole('textbox', { name: 'Venue' })
    const title = screen.getByRole('textbox', { name: 'Title' })
    fireEvent.change(venue, { target: { value: 'MedIA' } })
    fireEvent.change(title, { target: { value: '' } })
    fireEvent.blur(title)
    fireEvent.blur(venue)
    const notes = await findNoteEditor()
    writeNote(notes, 'my notes')
    fireEvent.blur(notes.contentDOM)
    await waitFor(() =>
      expect(stored).toMatchObject({
        title: 'nnU-Net',
        venue: 'MedIA',
        notes: 'my notes',
      })
    )
  })

  it('undoes its own deletion', async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Delete paper' }))
    fireEvent.click(await screen.findByText('Undo'))
    expect(onDeleted).toHaveBeenCalledOnce()
    await waitFor(() => expect(commands.undo).toHaveBeenCalledWith(42))
  })

  it('opens an idea that uses it', async () => {
    fireEvent.click(
      await screen.findByRole('button', { name: 'Pseudo labels' })
    )
    expect(useUIStore.getState()).toMatchObject({ focusIdeaId: 7 })
  })
})
