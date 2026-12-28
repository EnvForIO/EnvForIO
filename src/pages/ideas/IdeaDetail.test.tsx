/**
 * Editing an idea: text saves when it loses focus and only if it changed,
 * each save sends the whole idea, and the deadline can be cleared.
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
      listIdeaPapers: ok([]),
      listIdeaSteps: ok([]),
      listIdeaLinks: ok([]),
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
    fireEvent.click(await screen.findByRole('button', { name: /Jan 21/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(commands.updateIdea).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({ deadline: null })
  })

  it('adds a tag', async () => {
    fireEvent.click(await screen.findByRole('button', { name: '#vision' }))
    await waitFor(() => expect(commands.updateIdea).toHaveBeenCalledOnce())
    expect(lastSave()?.[1]).toMatchObject({ tagIds: [1] })
  })
})
