/**
 * One page for a paper wherever it is from: links elsewhere in the app select
 * it with and without Zotero, and a sync or becoming a paper loses nothing
 * that is being typed, nor saves old details over Zotero's.
 */
import { beforeEach, expect, it, vi } from 'vitest'
import { useQueryClient } from '@tanstack/react-query'
import type { Paper, PaperUpdate, ZoteroItem } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { findNoteEditor, writeNote } from '@/test/note-editor'
import { PapersPage } from './PapersPage'

const db = vi.hoisted(() => ({
  papers: new Map<number, Paper>(),
  items: [] as ZoteroItem[],
  connected: false,
}))

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok =
    <Args extends unknown[]>(run: (...args: Args) => unknown) =>
    (...args: Args) =>
      Promise.resolve({ status: 'ok', data: structuredClone(run(...args)) })
  const all = () => [...db.papers.values()]
  const paperOf = (key: string) => all().find(p => p.zoteroKey === key)
  const withPaper = (item: ZoteroItem) => ({
    ...item,
    paperId: paperOf(item.key)?.id ?? null,
  })
  return {
    ...real,
    commands: {
      zoteroStatus: ok(() => ({
        state: 'Ready',
        readAt: db.connected ? '2026-12-24T14:05:00Z' : null,
        itemCount: 0,
        changes: null,
        groupsMissing: false,
        behind: [],
      })),
      listLibrary: ok(() => db.items.map(withPaper)),
      listZoteroCollections: ok(() => []),
      listZoteroLibraries: ok(() => []),
      getZoteroItem: ok((key: string) => {
        const item = db.items.find(i => i.key === key)
        return {
          item: item && withPaper(item),
          summary: '',
          collections: [],
          libraries: [''],
          paper: paperOf(key) ?? null,
        }
      }),
      keepZoteroItem: ok((key: string) => {
        const item = db.items.find(i => i.key === key)
        const paper = paperOf(key) ?? {
          ...(item as unknown as Paper),
          id: 50,
          status: 'ToRead' as const,
          notes: '',
          zoteroKey: key,
        }
        db.papers.set(paper.id, paper)
        return paper
      }),
      listPapers: ok(all),
      getPaper: ok((id: number) => db.papers.get(id)),
      getPaperCounts: ok(() => ({ all: db.papers.size, byStatus: [] })),
      updatePaper: ok((id: number, update: PaperUpdate) => {
        db.papers.set(id, { ...(db.papers.get(id) as Paper), ...update })
        return db.papers.get(id)
      }),
      listPaperIdeas: ok(() => []),
      listIdeas: ok(() => []),
      listLinkingNotes: ok(() => []),
    },
  }
})

const details = (title: string) => ({
  title,
  authors: ['Ada Lovelace'],
  year: 1843,
  venue: 'Notes',
  doi: null,
  arxivId: null,
  url: '',
})
const paper = (id: number, title: string, zoteroKey: string | null = null) =>
  db.papers.set(id, {
    ...details(title),
    id,
    zoteroKey,
    kind: 'misc',
    summary: '',
    status: 'ToRead',
    notes: '',
    ideaCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
  })
const item = (key: string, title: string): ZoteroItem => ({
  ...details(title),
  key,
  citationKey: null,
  hasPdf: true,
  addedAt: '2026-01-01T00:00:00Z',
  paperId: null,
  library: 0,
  copyOf: null,
  fileType: null,
})

/** With a button for what follows a sync. */
function Page() {
  const client = useQueryClient()
  const refetch = () => client.invalidateQueries({ queryKey: ['papers'] })
  return (
    <>
      <button onClick={() => void refetch()}>refetch</button>
      <PapersPage />
    </>
  )
}

const heading = (name: string) => screen.findByRole('heading', { name })
const title = (text: string) =>
  waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue(text)
  )
const openPaper = (id: number) => act(() => useUIStore.getState().openPaper(id))

beforeEach(() => {
  db.papers.clear()
  db.items = []
  db.connected = false
  localStorage.clear()
  useUIStore.setState({ focusPaperId: null })
  useLibraryStore.setState(useLibraryStore.getInitialState())
})

it('selects a linked paper without Zotero, also when the page is open', async () => {
  paper(1, 'First')
  paper(2, 'Second')
  openPaper(2)
  render(<Page />)
  await title('Second')
  fireEvent.click(await screen.findByRole('button', { name: /First/ }))
  await title('First')
  fireEvent.change(screen.getByPlaceholderText(/^Search/), {
    target: { value: 'zzz' },
  })
  openPaper(2)
  await title('Second')
  expect(screen.getByPlaceholderText(/^Search/)).toHaveValue('')
})

it('selects a linked paper in the Zotero list, whatever it showed', async () => {
  db.connected = true
  db.items = [item('AAAA1111', 'Known'), item('BBBB1111', 'Other')]
  paper(1, 'Known', 'AAAA1111')
  paper(2, 'By hand')
  useLibraryStore.setState({ view: { kind: 'status', status: 'Read' } })
  openPaper(1)
  render(<Page />)
  await heading('Known')
  const search = screen.getByRole('textbox', { name: /^Search/ })
  fireEvent.change(search, { target: { value: 'other' } })
  await heading('Known') // still selected
  fireEvent.click(screen.getByRole('option', { name: /Other/ }))
  await heading('Other')
  openPaper(2)
  await title('By hand')
  openPaper(1)
  await heading('Known')
  act(() => useLibraryStore.getState().openItem('BBBB1111')) // back from its map
  await heading('Other')
})

it('is as it was after another page', async () => {
  db.connected = true
  db.items = [item('AAAA1111', 'Known'), item('BBBB1111', 'Other')]
  const { unmount } = render(<Page />)
  fireEvent.click(await screen.findByRole('option', { name: /Other/ }))
  const field = () => screen.findByRole('textbox', { name: /^Search/ })
  fireEvent.change(await field(), { target: { value: 'oth' } })
  unmount()
  render(<Page />)
  await heading('Other')
  expect(await field()).toHaveValue('oth')
  expect(screen.getAllByRole('option')).toHaveLength(1)
})

it('keeps notes being written when the item becomes a paper and syncs', async () => {
  db.connected = true
  db.items = [item('AAAA1111', 'Old title')]
  render(<Page />)
  fireEvent.click(await screen.findByRole('option', { name: /Old title/ }))
  const notes = await findNoteEditor()
  writeNote(notes, 'half a sent')

  // Linked to an idea from elsewhere, and renamed in Zotero.
  paper(50, 'New title', 'AAAA1111')
  db.items = [item('AAAA1111', 'New title')]
  fireEvent.click(screen.getByText('refetch'))
  await heading('New title')
  expect(await findNoteEditor()).toBe(notes)
  expect(notes.state.doc.toString()).toBe('half a sent')
  fireEvent.blur(notes.contentDOM)
  await waitFor(() =>
    expect(db.papers.get(50)).toMatchObject({
      title: 'New title',
      notes: 'half a sent',
    })
  )
  expect(db.papers.size).toBe(1)
})

it('never saves typed details over those a sync brought', async () => {
  paper(1, 'Typed long ago')
  openPaper(1)
  render(<Page />)
  await title('Typed long ago')
  const field = screen.getByRole('textbox', { name: 'Title' })
  fireEvent.change(field, { target: { value: 'Being typed' } }) // no blur
  db.connected = true
  db.items = [item('AAAA1111', 'From Zotero')]
  paper(1, 'From Zotero', 'AAAA1111')
  fireEvent.click(screen.getByText('refetch'))
  await heading('From Zotero')
  await act(() => new Promise(done => setTimeout(done, 50)))
  expect(db.papers.get(1)?.title).toBe('From Zotero')
  expect(screen.getByRole('heading', { name: 'From Zotero' })).toBeVisible()
})
