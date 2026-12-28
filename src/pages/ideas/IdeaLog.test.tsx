/** The log mixes the user's entries and the results of runs, by date. */
import { describe, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { IdeaLog } from './IdeaLog'

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      listIdeaLogs: ok([
        { id: 2, ideaId: 7, date: '2026-12-26', text: 'wrote the loss' },
        { id: 1, ideaId: 7, date: '2026-12-20', text: 'started' },
      ]),
      listIdeaJobs: ok([
        {
          id: 4,
          target: { kind: 'ssh', host: 'lab' },
          name: 'train.py',
          gpus: [0, 1],
          startedAt: 0,
          lastSeenAt: 3_600_000,
          endedAt: 3_660_000,
          date: '2026-12-24',
          aim: '',
          result: 'EMA helps',
          outcome: 'Worked',
          link: '',
          idea: { id: 7, title: 'EMA' },
        },
      ]),
      changeJob: ok(null),
    },
  }
})

describe('IdeaLog', () => {
  it('shows a run among the entries and can take it out', async () => {
    render(<IdeaLog ideaId={7} />)
    const run = await screen.findByText('EMA helps')
    expect(
      screen.getByText('train.py on lab, GPU 0, 1, ran 1h 01m')
    ).toBeVisible()
    const before = screen.getByText('wrote the loss')
    const after = screen.getByText('started')
    const follows = Node.DOCUMENT_POSITION_FOLLOWING
    expect(before.compareDocumentPosition(run) & follows).toBeTruthy()
    expect(run.compareDocumentPosition(after) & follows).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove from this idea' })
    )
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(4, { idea: null })
    )
  })
})
