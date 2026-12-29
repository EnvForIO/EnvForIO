import { toast, Toaster } from 'sonner'
import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type Submission } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { useSubmissionDialog } from '../dialog-store'
import { useSubmissionList } from './list-store'
import { useNoteDrafts } from './note-draft'
import { ownDate, paper } from './made-up'
import { SubmissionsPage } from './SubmissionsPage'

waitForToastsToClose()

const note = vi.fn()
const show = (papers: Submission[]) => {
  Object.assign(commands, {
    listSubmissions: () => Promise.resolve({ status: 'ok', data: papers }),
    noteSubmission: note.mockResolvedValue({
      status: 'ok',
      data: { submission: papers[0], undo: null },
    }),
  })
  render(<SubmissionsPage />)
}

beforeEach(() => {
  note.mockClear()
  toast.dismiss() // of the test before
  localStorage.clear()
  useNoteDrafts.setState({ drafts: {} })
  Element.prototype.scrollIntoView = vi.fn()
  useSubmissionList.setState({
    by: 'publisher',
    order: 'next',
    folded: {},
    figure: 'papers',
    role: null,
    asked: [],
    askedOf: 0,
    deleted: null,
    last: null,
  })
})

const rejected = paper({
  id: 2,
  title: 'Slice-wise attention',
  publisher: 'OpenReview',
  outcome: 'Rejected',
  counts: false,
  needs: 'ChooseNext',
  isMyTurn: true,
})

it('has one sentence and one button without any', async () => {
  show([])
  fireEvent.click(await screen.findByText('Add a submission'))
  expect(screen.getAllByRole('button')).toHaveLength(1)
  expect(useSubmissionDialog.getState().prefill).toEqual({})
})

it('has no filters and no groups for one', async () => {
  show([paper()])
  await screen.findByText('Learned message budgets')
  expect(screen.queryByText('Fold all')).toBeNull()
  expect(screen.queryByText('Needs you')).toBeNull()
})

it('filters by a number, and folds a group for good', async () => {
  show([paper(), rejected])
  fireEvent.click(await screen.findByRole('button', { name: '1 needs you' }))
  expect(screen.queryByText('Learned message budgets')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '1 needs you' }))
  fireEvent.click(screen.getByRole('button', { name: 'IEEE, 1 paper' }))
  expect(screen.queryByText('Learned message budgets')).toBeNull()
  expect(localStorage.getItem('submission-list')).toContain('IEEE')
})

it('notes with one key and Save that nothing changed', async () => {
  show([paper(), rejected])
  const row = await screen.findByRole('button', { name: /^.*Learned/ })
  fireEvent.keyDown(row, { key: 'n' })
  expect(await screen.findByLabelText('No change')).toBeChecked()
  expect(note).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() =>
    expect(note).toHaveBeenCalledWith(1, {
      step: { type: 'NoChange' },
      since: null,
      lookOn: '2026-12-03', // two weeks from the 19th
    })
  )
  await waitFor(() => expect(screen.queryByText('No change')).toBeNull())
})

it('asks about several papers, one after the other', async () => {
  useSubmissionList.getState().lookThrough([3, 1, 9])
  show([
    paper(),
    paper({ id: 2, title: 'Not asked about' }),
    paper({ id: 3, title: 'Tactile maps' }),
  ])
  // From the top; 9 is gone.
  await screen.findByText('1 of 2')
  expect(screen.getAllByText('to look at')).toHaveLength(1)
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText('2 of 2')
  expect(note).toHaveBeenLastCalledWith(1, expect.anything())
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() => expect(screen.queryByText('2 of 2')).toBeNull())
  expect(note).toHaveBeenLastCalledWith(3, expect.anything())
})

it('does not drop a deadline that is typed in part', async () => {
  show([paper(), rejected])
  const row = await screen.findByRole('button', { name: /^.*Learned/ })
  fireEvent.keyDown(row, { key: 'n' })
  fireEvent.click(await screen.findByText('Major revision'))
  const due = screen.getByLabelText('Day and hour')
  fireEvent.change(due, { target: { value: 'jan 12 4:' } })
  screen.getByText('Finish the date first, or empty it if it is not known.')
  fireEvent.click(screen.getByText('Save'))
  expect(note).not.toHaveBeenCalled()
})

it('shows the first three of many that need the user', async () => {
  show(
    [1, 2, 3, 4, 5, 6, 7].map(id => ({ ...rejected, id, title: `Paper ${id}` }))
  )
  const more = await screen.findByText('4 more')
  expect(screen.getAllByText('Paper 3')).toHaveLength(2) // and in its group
  expect(screen.getAllByText('Paper 4')).toHaveLength(1)
  fireEvent.click(more)
  // The list itself is these now.
  expect(screen.queryByText('Needs you')).toBeNull()
  expect(screen.getAllByText('Paper 3')).toHaveLength(1)
})

it('offers to add an address where a group has none', async () => {
  show([paper(), rejected])
  // Not for the rejected one's group.
  expect(await screen.findAllByText("Add the site's address")).toHaveLength(1)
})

it('notes the decision, with the date known before', async () => {
  const dueAt = new Date(2027, 2, 3, 4).getTime()
  const letter = ownDate({ kind: 'Revise', name: '', day: '2027-03-03', dueAt })
  show([paper({ dates: [letter] }), rejected])
  const row = await screen.findByRole('button', { name: /^.*Learned/ })
  fireEvent.keyDown(row, { key: 'n' })
  fireEvent.click(await screen.findByText('Major revision'))
  screen.getByText('Response letter due')
  // The cursor is in the date already, and Enter saves.
  const due = screen.getByLabelText('Day and hour')
  await waitFor(() => expect(due).toHaveFocus())
  fireEvent.keyDown(due, { key: 'Enter' })
  await waitFor(() =>
    expect(note).toHaveBeenCalledWith(1, {
      step: { type: 'RevisionAsked', dueAt, decision: 'Major revision' },
      since: '2026-11-19',
      lookOn: null,
    })
  )
})

it('keeps a decision in the venue’s own words', async () => {
  show([paper(), rejected])
  const row = await screen.findByRole('button', { name: /^.*Learned/ })
  fireEvent.keyDown(row, { key: 'n' })
  fireEvent.click(await screen.findByLabelText('Rejected'))
  fireEvent.change(screen.getByLabelText('In its own words'), {
    target: { value: ' Transfer offered ' },
  })
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() =>
    expect(note).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        step: { type: 'Rejected', decision: 'Transfer offered' },
      })
    )
  )
})

it('marks the next date as done from the menu, and undoes it', async () => {
  const save = vi.fn().mockResolvedValue({ status: 'ok', data: null })
  Object.assign(commands, { changeSubmissionDate: save })
  const name = 'Signed copyright transfer form of the publisher'
  const later = ownDate({ id: 8, name: 'Registration', day: '2027-01-20' })
  render(<Toaster />)
  show([paper({ dates: [later, ownDate({ id: 7, name })] }), rejected])
  const [row] = await screen.findAllByRole('button', { name: /^.*Learned/ })
  if (!row) throw new Error('no row')
  fireEvent.contextMenu(row)
  expect(screen.queryByText('Mark Registration as done')).toBeNull()
  fireEvent.click(await screen.findByText('Mark Signed copyright tra… as done'))
  const done = { kind: 'Other', name, day: '2026-12-02', dueAt: null }
  await waitFor(() =>
    expect(save).toHaveBeenLastCalledWith(7, { ...done, doneOn: '2026-11-19' })
  )
  fireEvent.click(await screen.findByText('Undo'))
  await waitFor(() =>
    expect(save).toHaveBeenLastCalledWith(7, { ...done, doneOn: null })
  )
})

it('opens the question from the status, and says there why it is refused', async () => {
  show([paper(), rejected])
  const why =
    'the revision was marked as sent on Dec 29. Correct that day first'
  note.mockResolvedValue({
    status: 'error',
    error: { type: 'Invalid', message: why },
  })
  fireEvent.click(await screen.findByText(/^In review, /))
  fireEvent.click(await screen.findByText('Minor revision'))
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText(new RegExp(`T${why.slice(1)}`))
  // Its page has the question, with what was chosen; and so has the list
  // again, when it was not answered there.
  const chosen = () =>
    expect(screen.getByLabelText('Minor revision')).toBeChecked()
  chosen()
  const list = useSubmissionList.getState
  fireEvent.click(screen.getByText('Show the dates'))
  expect(useUIStore.getState().submissionId).toBe(1)
  expect(list().asked).toEqual([{ id: 1, place: 'page' }])
  cleanup()
  show([paper(), rejected])
  await screen.findByText('Minor revision')
  chosen()
  fireEvent.click(screen.getByText('Cancel'))
  expect(useNoteDrafts.getState().drafts).toEqual({})
})
