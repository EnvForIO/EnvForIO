/**
 * Editing an idea: text saves when it loses focus and only if it changed,
 * each save sends the whole idea, and the facts under the title are changed by
 * a click on them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { commands, type Idea } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { IdeaDetail } from './IdeaDetail'

const idea: Idea = {
  id: 7,
  title: 'Pseudo labels',
  description: '',
  status: 'Spark',
  priority: 0,
  isPinned: false,
  venue: 'MICCAI',
  deadline: '2027-01-21',
  projectId: null,
  tags: [],
} as unknown as Idea

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      getIdea: vi.fn(),
      updateIdea: vi.fn(),
      listTags: ok([{ id: 1, name: 'vision', color: '#64748b' }]),
      listProjects: ok([]),
      listConferences: ok({ conferences: [] }),
      getToday: vi.fn().mockResolvedValue('2026-12-28'),
      getProjectHealth: ok([]),
      getIdeaCounts: ok({ byTag: [], byStatus: [] }),
      getIdeaNotes: ok(''),
      listIdeaLogs: ok([]),
      listIdeaJobs: ok([]),
      listRunningJobs: ok([]),
      listIdeaProblems: ok([]),
      listIdeaTodos: ok([]),
      listIdeaPapers: ok([]),
      listIdeaSteps: ok([]),
      listIdeaLinks: ok([]),
      listLinkingNotes: ok([
        {
          path: 'Weekly/Dec 28.md',
          sentences: [[{ text: 'See Pseudo labels', isHit: true }]],
        },
      ]),
    },
  }
})

const lastSave = () => vi.mocked(commands.updateIdea).mock.lastCall

describe('IdeaDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(commands.getIdea).mockResolvedValue({ status: 'ok', data: idea })
    vi.mocked(commands.updateIdea).mockResolvedValue({
      status: 'ok',
      data: idea,
    })
    render(<IdeaDetail id={7} onDeleted={vi.fn()} />)
  })

  it('saves the title on blur, on one line, and only when it changed', async () => {
    const title = await screen.findByRole('textbox', { name: 'Title' })
    fireEvent.blur(title)
    expect(commands.updateIdea).not.toHaveBeenCalled()
    fireEvent.change(title, { target: { value: 'Pseudo\nlabels, again' } })
    fireEvent.blur(title)
    await waitFor(() => expect(commands.updateIdea).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({
      title: 'Pseudo labels, again',
      venue: 'MICCAI',
      deadline: '2027-01-21',
    })
  })

  it('does not save an empty title', async () => {
    const title = await screen.findByRole('textbox', { name: 'Title' })
    fireEvent.change(title, { target: { value: '  ' } })
    fireEvent.blur(title)
    expect(commands.updateIdea).not.toHaveBeenCalled()
  })

  it('clears the deadline', async () => {
    fireEvent.click(
      await screen.findByRole('button', { name: 'MICCAI, 24 days left' })
    )
    fireEvent.click(await screen.findByRole('button', { name: /Jan 21/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(commands.updateIdea).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({ deadline: null })
  })

  it('names the notes that link to it', async () => {
    expect(await screen.findByText('Linked from')).toBeVisible()
    expect(screen.getByRole('button', { name: /^Dec 28/ })).toBeVisible()
    expect(commands.listLinkingNotes).toHaveBeenCalledWith({
      type: 'Idea',
      id: 7,
    })
  })

  it('adds a tag', async () => {
    const more = await screen.findByRole('button', { name: 'Detail' })
    fireEvent.keyDown(more, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Tags' }))
    fireEvent.click(await screen.findByRole('option', { name: '#vision' }))
    await waitFor(() => expect(commands.updateIdea).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({ tagIds: [1] })
  })
})
