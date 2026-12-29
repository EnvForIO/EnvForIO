/** Where a paper that was turned down goes next, when that is only planned. */
import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type Submission } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/test/test-utils'
import { useSubmissionDialog } from '../dialog-store'
import { goElsewhere } from './go-elsewhere'
import { paper } from './made-up'
import { SubmissionDialog } from './SubmissionDialog'

const rejected = paper({
  title: 'Slice-wise attention',
  venue: 'MICCAI 2026',
  idea: { id: 5, title: 'Attention by slices' },
  stage: 'Decided',
  outcome: 'Rejected',
  counts: false,
  needs: 'ChooseNext',
})
const idea = { id: 5, title: 'Attention by slices', venue: '', projectId: null }
const ok = (data: unknown) => vi.fn().mockResolvedValue({ status: 'ok', data })

beforeEach(() => {
  Object.assign(commands, {
    getToday: () => Promise.resolve('2026-12-28'),
    listSubmissions: ok([rejected]),
    listIdeas: ok([idea]),
    listProjects: ok([]),
    listProjectTemplates: () =>
      Promise.resolve([
        { id: 'journal', phases: [{ name: 'Writing', daysBefore: 7 }] },
      ]),
    guessVenue: ok(null),
    createProject: ok({ id: 9 }),
    setIdeaProject: ok(null),
    noteSubmission: ok({ submission: rejected, undo: 3 }),
  })
})

async function plan(s: Submission = rejected) {
  render(<SubmissionDialog />)
  goElsewhere(s)
  fireEvent.click(await screen.findByLabelText('Plan for a journal'))
  // The templates are read by the time anybody has typed a name.
  await act(() => new Promise(done => setTimeout(done, 20)))
}
const create = () => screen.getByRole('button', { name: 'Create plan' })

it('plans a journal without a date, and there is no choice left', async () => {
  await plan()
  expect(screen.getByText('Name the journal first')).toBeVisible()
  fireEvent.click(create())
  expect(commands.createProject).not.toHaveBeenCalled()
  const name = screen.getByLabelText('Journal')
  fireEvent.change(name, { target: { value: ' IEEE TMI ' } })
  fireEvent.click(create())
  await waitFor(() =>
    expect(commands.noteSubmission).toHaveBeenCalledWith(rejected.id, {
      step: { type: 'LetRest' },
      since: null,
      lookOn: null,
    })
  )
  expect(commands.createProject).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ name: 'IEEE TMI', deadline: null }),
    'journal',
    [{ name: 'Writing', endDate: null, budget: null }]
  )
  expect(commands.setIdeaProject).toHaveBeenCalledWith(5, 9)
  await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBe(9))
  expect(useSubmissionDialog.getState().prefill).toBeNull()
})

it('takes a target date of the user’s own, but none gone by', async () => {
  await plan()
  const name = screen.getByLabelText('Journal')
  fireEvent.change(name, { target: { value: 'IEEE TMI' } })
  const pick = async (day: string) => {
    const target = screen.getByRole('group', { name: /^Target date/ })
    fireEvent.click(within(target).getByRole('button'))
    const field = await screen.findByLabelText('Type a day')
    fireEvent.change(field, { target: { value: day } })
    fireEvent.keyDown(field, { key: 'Enter' })
  }
  await pick('2026-12-01')
  expect(screen.getByText('The target date has gone by')).toBeVisible()
  await pick('2027-03-01')
  fireEvent.click(create())
  await waitFor(() =>
    expect(commands.createProject).toHaveBeenCalledWith(
      expect.objectContaining({ deadline: '2027-03-01' }),
      'journal',
      [{ name: 'Writing', endDate: '2027-02-22', budget: null }]
    )
  )
})

it('fills in the venue it was planned for', () => {
  goElsewhere({ ...rejected, plannedFor: 'IEEE TMI' })
  expect(useSubmissionDialog.getState().prefill?.venue).toBe('IEEE TMI')
})
