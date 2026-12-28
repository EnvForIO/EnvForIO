/**
 * The Library with Zotero: that it is asked only on a click, what each
 * outcome looks like, and that a status makes EnvForIO's own paper.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  commands,
  type ZoteroItem,
  type ZoteroState,
  type ZoteroStatus,
} from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { Toaster } from '@/components/ui/sonner'
import { useLibraryStore } from '@/store/library-store'
import { IdeaPapers } from '@/pages/ideas/IdeaPapers'
import { PapersPage } from './PapersPage'

waitForToastsToClose()

vi.mock('@tauri-apps/plugin-clipboard-manager', () => ({
  writeText: vi.fn().mockResolvedValue(undefined),
}))

const item: ZoteroItem = {
  key: 'AAAA1111',
  title: 'Roots',
  authors: Array.from({ length: 200 }, (_, i) => `Ada Author${i}`),
  year: 2020,
  venue: 'Leaves',
  doi: null,
  arxivId: null,
  url: '',
  citationKey: null,
  hasPdf: true,
  addedAt: '2026-01-01T00:00:00Z',
  paperId: null,
  library: 0,
  copyOf: null,
  fileType: null,
}

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      zoteroStatus: vi.fn(),
      refreshZotero: vi.fn(),
      listLibrary: vi.fn(),
      listZoteroCollections: ok([]),
      listZoteroLibraries: vi.fn(),
      libraryBibtex: ok({ text: '@article{a}', leftOut: 1 }),
      getZoteroItem: vi.fn(),
      getPaper: ok({
        id: 9,
        title: 'Roots',
        authors: ['Ada Author0'],
        year: 2020,
        venue: 'Leaves',
        doi: null,
        arxivId: null,
        summary: 'About roots.',
        status: 'ToRead',
        notes: '',
        zoteroKey: 'AAAA1111',
      }),
      listPaperIdeas: ok([]),
      keepZoteroItem: ok({ id: 9, title: 'Roots', notes: '' }),
      updatePaper: ok({ id: 9 }),
      openInZotero: ok(null),
      listPapers: ok([]),
      getPaperCounts: ok({ all: 0, byStatus: [] }),
      listIdeas: ok([]),
      listIdeaPapers: ok([]),
      linkPaper: ok(null),
    },
  }
})

const library = (id: number, name: string, itemCount: number) => ({
  id,
  name,
  itemCount,
  isBehind: false,
  readAt: '2026-12-24T14:05:00Z',
})

const status = (
  state: ZoteroState,
  readAt: string | null,
  changes: ZoteroStatus['changes'] = null,
  more: Partial<ZoteroStatus> = {}
) => ({
  status: 'ok' as const,
  data: {
    state,
    readAt,
    itemCount: 1,
    changes,
    groupsMissing: false,
    behind: [],
    ...more,
  },
})
const READ_AT = '2026-12-24T14:05:00Z'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  // jsdom has neither.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    }
  )
  Element.prototype.scrollIntoView = vi.fn()
  useLibraryStore.setState({ syncing: false, outcome: null })
  vi.mocked(commands.listLibrary).mockResolvedValue({
    status: 'ok',
    data: [item],
  })
  vi.mocked(commands.getZoteroItem).mockResolvedValue({
    status: 'ok',
    data: {
      item,
      summary: 'About roots.',
      collections: [],
      libraries: [''],
      paper: null,
    },
  })
  vi.mocked(commands.zoteroStatus).mockResolvedValue(status('Ready', READ_AT))
  vi.mocked(commands.listZoteroLibraries).mockResolvedValue({
    status: 'ok',
    data: [library(0, '', 1)],
  })
})

const notConnected = () =>
  vi
    .mocked(commands.zoteroStatus)
    .mockResolvedValue(status('NotConnected', null))

describe('connecting', () => {
  it.each([
    ['Unreachable', /is closed/],
    ['SwitchedOff', /Settings > Advanced > Miscellaneous/],
    ['TooOld', /Zotero 10 or newer/],
    ['TimedOut', /too long/],
    ['Unexpected', /port \(23119\)/],
  ] as const)('explains %s, after the click only', async (state, text) => {
    notConnected()
    vi.mocked(commands.refreshZotero).mockResolvedValue(status(state, null))
    render(<PapersPage />)
    const connect = await screen.findByRole('button', { name: 'Connect' })
    expect(commands.refreshZotero).not.toHaveBeenCalled()
    expect(screen.queryByText(text)).not.toBeInTheDocument()
    fireEvent.click(connect)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
  })

  it('lets papers be added by hand instead', async () => {
    notConnected()
    render(<PapersPage />)
    fireEvent.click(await screen.findByText('Add papers by hand instead'))
    expect(screen.getByPlaceholderText(/Paste a DOI/)).toBeInTheDocument()
    expect(screen.getByText('Connect Zotero')).toBeInTheDocument()
  })
})

describe('the library', () => {
  it('is read from the last sync until Sync is clicked, once', async () => {
    vi.mocked(commands.refreshZotero).mockResolvedValue(
      status('Ready', READ_AT, { added: 12, updated: 3, removed: 0 })
    )
    render(<PapersPage />)
    await screen.findByText('Roots')
    expect(screen.getByText(/^Last synced .*24/)).toBeInTheDocument()
    fireEvent.focus(window)
    expect(commands.refreshZotero).not.toHaveBeenCalled()

    const sync = screen.getByRole('button', { name: 'Sync' })
    fireEvent.click(sync)
    fireEvent.click(sync)
    expect(await screen.findByText('12 new, 3 updated')).toBeInTheDocument()
    expect(commands.refreshZotero).toHaveBeenCalledOnce()
  })

  it('stays as it is when a sync does not work', async () => {
    vi.mocked(commands.refreshZotero).mockResolvedValue(
      status('Unreachable', READ_AT)
    )
    render(<PapersPage />)
    await screen.findByText('Roots')
    fireEvent.click(screen.getByRole('button', { name: 'Sync' }))
    expect(await screen.findByText('Zotero is closed')).toBeInTheDocument()
    expect(screen.getByText('Roots')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('Zotero is closed')).not.toBeInTheDocument()
  })

  it('shows an item and opens it in Zotero', async () => {
    render(<PapersPage />)
    fireEvent.click(await screen.findByRole('option', { name: /Roots/ }))
    expect(await screen.findByText('About roots.')).toBeInTheDocument()
    expect(screen.queryByText(/Author150/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('and 190 more'))
    expect(screen.getByText(/Author150/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open PDF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show in Zotero' }))
    expect(vi.mocked(commands.openInZotero).mock.calls).toEqual([
      ['AAAA1111', 'Pdf'],
      ['AAAA1111', 'Item'],
    ])
    expect(commands.keepZoteroItem).not.toHaveBeenCalled() // looking keeps nothing
  })

  it('makes a paper of an item that gets notes', async () => {
    render(<PapersPage />)
    fireEvent.click(await screen.findByRole('option', { name: /Roots/ }))
    fireEvent.click(await screen.findByText(/Click to write reading notes/))
    const box = document.querySelector('textarea') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'Read this' } })
    fireEvent.blur(box)
    await waitFor(() => expect(commands.updatePaper).toHaveBeenCalledOnce())
    expect(commands.keepZoteroItem).toHaveBeenCalledWith('AAAA1111')
    expect(vi.mocked(commands.updatePaper).mock.lastCall).toMatchObject([
      9,
      { title: 'Roots', notes: 'Read this' },
    ])
  })
})

it('links a paper to an idea by a few letters, without asking Zotero', async () => {
  render(<IdeaPapers ideaId={4} />)
  const input = screen.getByRole('combobox', { name: /a few letters/ })
  await waitFor(() => expect(commands.listLibrary).toHaveBeenCalled())
  fireEvent.change(input, { target: { value: 'roo' } })
  await screen.findByRole('option', { name: /Roots/ })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() =>
    expect(commands.linkPaper).toHaveBeenCalledWith(4, 9, 'Inspiration', '')
  )
  expect(commands.refreshZotero).not.toHaveBeenCalled()
})

it('links to an idea from the list, and leaves a link that is there alone', async () => {
  const idea = { id: 4, title: 'Trees' }
  vi.mocked(commands.listIdeas).mockResolvedValue({
    status: 'ok',
    data: [idea] as Bindings.Idea[],
  })
  render(<PapersPage />)
  fireEvent.click(await screen.findByRole('option', { name: /Roots/ }))
  const link = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Link to idea' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Trees' }))
  }
  await link()
  await waitFor(() =>
    expect(commands.linkPaper).toHaveBeenCalledWith(4, 9, 'Reference', '')
  )
  vi.mocked(commands.listIdeaPapers).mockResolvedValue({
    status: 'ok',
    data: [{ paper: { id: 9 }, note: 'why' }] as Bindings.IdeaPaper[],
  })
  await link()
  await waitFor(() => expect(commands.listIdeaPapers).toHaveBeenCalledTimes(2))
  expect(commands.linkPaper).toHaveBeenCalledOnce()
})

describe('groups and files without details', () => {
  const lab: ZoteroItem = { ...item, key: '7/BBBB1111', library: 7 }
  const items: ZoteroItem[] = [
    item,
    { ...lab, copyOf: 'AAAA1111' },
    { ...lab, key: '7/CCCC1111', title: 'Only in the lab' },
    { ...item, key: 'FILE1111', title: 'Scan', fileType: 'Pdf' },
  ]
  beforeEach(() => {
    vi.mocked(commands.listLibrary).mockResolvedValue({
      status: 'ok',
      data: items,
    })
    vi.mocked(commands.listZoteroLibraries).mockResolvedValue({
      status: 'ok',
      data: [library(0, '', 2), { ...library(7, 'Lab', 2), isBehind: true }],
    })
    useLibraryStore.setState({ view: { kind: 'all' }, columnOpen: true })
  })

  it('show a paper once in all, and in each library that has it', async () => {
    render(<PapersPage />)
    await screen.findByRole('option', { name: /Only in the lab/ })
    expect(screen.getAllByRole('option')).toHaveLength(3)
    fireEvent.click(await screen.findByTitle('Lab'))
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getByRole('option', { name: /Roots/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /could not read/ })).toBeVisible()
  })

  it('open in the library they are shown in', async () => {
    vi.mocked(commands.getZoteroItem).mockImplementation(key =>
      Promise.resolve({
        status: 'ok',
        data: {
          item: items.find(i => i.key === key) ?? item,
          summary: '',
          collections: [],
          libraries: ['', 'Lab'],
          paper: null,
        },
      })
    )
    useLibraryStore.setState({ view: { kind: 'library', id: 7 } })
    render(<PapersPage />)
    fireEvent.click(await screen.findByRole('option', { name: /Roots/ }))
    expect(await screen.findByText('My Library, Lab')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open PDF' }))
    expect(commands.openInZotero).toHaveBeenCalledWith('7/BBBB1111', 'Pdf')
  })

  it('say so without details, and what BibTeX left out', async () => {
    render(
      <>
        <PapersPage />
        <Toaster />
      </>
    )
    const scan = await screen.findByRole('option', { name: /Scan/ })
    expect(scan).toHaveTextContent('No details in Zotero yet')
    fireEvent.click(scan)
    fireEvent.click(screen.getByRole('option', { name: /Roots/ }), {
      ctrlKey: true,
    })
    fireEvent.click(await screen.findByRole('button', { name: /BibTeX/ }))
    expect(await screen.findByText(/^1 left out/)).toBeInTheDocument()
    expect(commands.libraryBibtex).toHaveBeenCalledWith(
      ['AAAA1111', 'FILE1111'],
      []
    )
  })

  it('ask for one sync after the update, and name a group that failed', async () => {
    const missing = { groupsMissing: true }
    vi.mocked(commands.zoteroStatus).mockResolvedValue(
      status('Ready', READ_AT, null, missing)
    )
    vi.mocked(commands.refreshZotero).mockResolvedValue(
      status('Ready', READ_AT, null, { behind: ['Lab'] })
    )
    render(<PapersPage />)
    expect(await screen.findByText(/^EnvForIO now also/)).toBeInTheDocument()
    expect(commands.refreshZotero).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sync' }))
    expect(
      await screen.findByText('Could not be read: Lab')
    ).toBeInTheDocument()
  })
})
