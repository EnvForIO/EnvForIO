/** Where a paper that was turned down goes next, when that is only planned. */
import { beforeEach, expect, it, vi } from 'vitest'
import { toast, Toaster } from 'sonner'
import { commands, type Submission } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
  within,
} from '@/test/test-utils'
import { dropUntrue } from '../around/told'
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

waitForToastsToClose()
beforeEach(() => {
  toast.dismiss()
  useUIStore.setState({ selectedProjectId: null })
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
    planNextVenue: ok({ projectId: 9, venue: 'IEEE TMI', undo: 3 }),
    undo: ok(null),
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

const named = (name: string) =>
  fireEvent.change(screen.getByLabelText('Journal'), {
    target: { value: name },
  })
const next = (more: object) => ({
  ideaId: 5,
  projectId: null,
  template: 'journal',
  phases: [{ name: 'Writing', endDate: null, budget: null }],
  round: null,
  input: expect.objectContaining({ name: 'IEEE TMI', deadline: null }),
  ...more,
})

it('plans a journal without a date in one change, with its Undo', async () => {
  render(<Toaster />)
  await plan()
  expect(screen.getByText('Name the journal first')).toBeVisible()
  fireEvent.click(create())
  expect(commands.planNextVenue).not.toHaveBeenCalled()
  named(' IEEE TMI ')
  fireEvent.click(create())
  await waitFor(() =>
    expect(commands.planNextVenue).toHaveBeenCalledExactlyOnceWith(
      rejected.id,
      next({})
    )
  )
  await waitFor(() => expect(useSubmissionDialog.getState().prefill).toBeNull())
  await screen.findByText('Planned for IEEE TMI')
  fireEvent.click(screen.getByText('Undo'))
  await waitFor(() => expect(commands.undo).toHaveBeenCalledWith(3))
})

it('takes a target date of the user’s own, but none gone by', async () => {
  await plan()
  named('IEEE TMI')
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
    expect(commands.planNextVenue).toHaveBeenCalledWith(
      rejected.id,
      next({
        phases: [{ name: 'Writing', endDate: '2027-02-22', budget: null }],
        input: expect.objectContaining({ deadline: '2027-03-01' }),
      })
    )
  )
})

const project = {
  id: 8,
  name: 'IEEE TMI',
  template: 'journal',
  color: '#346db2',
  isArchived: false,
}

it('adds the paper to the project a journal has, and never makes a second', async () => {
  Object.assign(commands, { listProjects: ok([project]) })
  await plan()
  named('ieee  tmi')
  await screen.findByText('IEEE TMI has a project. This paper is added to it.')
  expect(screen.queryByText('Target date (optional)')).toBeNull()
  expect(screen.queryByText('Create plan')).toBeNull()
  expect(screen.queryByText(/^This makes a project/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Add to the project' }))
  await waitFor(() =>
    expect(commands.planNextVenue).toHaveBeenCalledWith(
      rejected.id,
      expect.objectContaining({ projectId: 8 })
    )
  )
})

it('asks for a new target date when that of the project has gone by', async () => {
  const over = { ...project, deadline: '2026-12-01' }
  Object.assign(commands, { listProjects: ok([over]) })
  await plan()
  named('IEEE TMI')
  await screen.findByText(/Its target date, Dec 1, has gone by/)
  const target = screen.getByRole('group', { name: /^Target date/ })
  fireEvent.click(within(target).getByRole('button'))
  const field = await screen.findByLabelText('Type a day')
  fireEvent.change(field, { target: { value: '2027-03-01' } })
  fireEvent.keyDown(field, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Add to the project' }))
  await waitFor(() =>
    expect(commands.planNextVenue).toHaveBeenCalledWith(
      rejected.id,
      expect.objectContaining({
        projectId: 8,
        input: expect.objectContaining({ deadline: '2027-03-01' }),
      })
    )
  )
})

it('says that the paper is planned there already, and opens that plan', async () => {
  const mine = { ...idea, projectId: 8 }
  const there = { ...rejected, needs: null, plannedFor: 'IEEE TMI' }
  Object.assign(commands, {
    listProjects: ok([project]),
    listIdeas: ok([mine]),
    listSubmissions: ok([there]),
  })
  await plan(there)
  named('IEEE TMI')
  await screen.findByText('This paper is planned for IEEE TMI already.')
  expect(
    screen.queryByRole('button', { name: /Create plan|Add to the project/ })
  ).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
  expect(useUIStore.getState().selectedProjectId).toBe(8)
  expect(useSubmissionDialog.getState().prefill).toBeNull()
})

it('fills in the venue it was planned for', () => {
  goElsewhere({ ...rejected, plannedFor: 'IEEE TMI' })
  expect(useSubmissionDialog.getState().prefill?.venue).toBe('IEEE TMI')
})

it('takes back its message with the plan, also for an earlier plan', async () => {
  const before = { ...rejected, plannedFor: 'Brain' }
  const after = { ...rejected, plannedFor: 'IEEE TMI' }
  const said = 'Planned for IEEE TMI'
  render(<Toaster />)
  await plan(before)
  named('IEEE TMI')
  fireEvent.click(create())
  await screen.findByText(said)
  act(() => dropUntrue([after]))
  expect(screen.getByText(said)).toBeVisible()
  act(() => dropUntrue([before]))
  await waitFor(() => expect(screen.queryByText(said)).toBeNull())
})
