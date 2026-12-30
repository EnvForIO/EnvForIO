import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import {
  commands,
  type SentProject,
  type Submission,
} from '@/lib/tauri-bindings'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { useUIStore } from '@/store/ui-store'
import { useSubmissionDialog } from '../dialog-store'
import { useSubmissionList } from '../list/list-store'
import { useKept } from './kept'
import { MyDayLines } from './MyDayLines'
import { ownDate, submission, toReply } from './test-submission'

const list = vi.fn()
const news = vi.fn()
const declineSubmission = vi
  .fn()
  .mockResolvedValue({ status: 'ok', data: null })
const changeSubmissionDate = vi
  .fn()
  .mockResolvedValue({ status: 'ok', data: ownDate() })
Object.assign(commands, {
  listSubmissions: list,
  getSubmissionNews: news,
  declineSubmission,
  changeSubmissionDate,
  getToday: vi.fn().mockResolvedValue('2026-12-28'),
})

const asked = (projectId: number, venue: string): SentProject => ({
  projectId,
  name: venue,
  venue,
  kind: 'Conference',
  deadline: '2026-12-21',
  idea: { id: 5, title: 'Budgets' } as SentProject['idea'],
  previous: null,
  author: 'First',
  isCorresponding: false,
})

function given(all: Submission[], toLook: number[], toAsk: SentProject[]) {
  list.mockResolvedValue({ status: 'ok', data: all })
  news.mockResolvedValue({ status: 'ok', data: { toLook, toAsk } })
  return render(<MyDayLines />)
}

// The dates here are fixed, so the clock is too.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 9) })
})
afterAll(() => {
  vi.useRealTimers()
})
beforeEach(() => {
  useKept.setState({ notYet: {} })
  useUIStore.setState(useUIStore.getInitialState())
})

it('shows nothing when there is nothing to say', async () => {
  const far = new Date(2027, 1, 12, 12).getTime()
  const { container } = given(
    [submission(), toReply({ id: 2, dueAt: far, finishOn: '2027-02-12' })],
    [],
    []
  )
  await waitFor(() => expect(news).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
})

it('names the first of what is due and leads to it', async () => {
  given([toReply({ id: 4 }), toReply({ id: 5, isMyTurn: false })], [], [])
  fireEvent.click(await screen.findByText(/^AAMAS 2027: rebuttal due/))
  expect(useUIStore.getState()).toMatchObject({
    page: 'submissions',
    submissionId: 4,
  })
  expect(screen.queryByText('1 more')).toBeNull() // a coauthor has it
})

it('names two papers, also one without a date', async () => {
  const open = { dueAt: null, finishOn: null, venue: 'ICLR 2027' }
  given(
    [
      toReply({ id: 7, ...open, needs: 'SendFinal' }),
      toReply({ id: 8, ...open }),
      toReply({ id: 4 }),
    ],
    [],
    []
  )
  await screen.findByText(/^AAMAS 2027: rebuttal due/)
  expect(screen.getByText('1 more')).toBeInTheDocument()
  fireEvent.click(screen.getByText('ICLR 2027: rebuttal due, set the date'))
  expect(useUIStore.getState().submissionId).toBe(8)
})

it('says the hour, also a week ahead', async () => {
  const dueAt = new Date(2027, 0, 4, 17).getTime()
  const date = ownDate({ name: 'Registration', day: '2027-01-04', dueAt })
  given([submission({ dates: [date] })], [], [])
  expect(
    await screen.findByText('AAMAS 2027: registration by Jan 4 17:00')
  ).toBeInTheDocument()
})

it('ticks a date of the user’s own, and only that', async () => {
  const s = submission({
    dates: [
      ownDate({ id: 6, day: '2026-12-29' }),
      ownDate({ id: 7, kind: 'Reply', name: '', day: '2026-12-29' }),
    ],
  })
  given([s], [], [])
  expect(await screen.findByText(/: rebuttal due/)).toBeInTheDocument()
  // One "Done": a rebuttal is sent, which is noted on its page.
  fireEvent.click(
    screen.getByRole('button', { name: 'Mark Copyright form as done' })
  )
  await waitFor(() =>
    expect(changeSubmissionDate).toHaveBeenCalledWith(
      6,
      expect.objectContaining({ kind: 'Other', doneOn: '2026-12-28' })
    )
  )
  expect(screen.getAllByText('Done')).toHaveLength(1)
})

it('leads to the list, which asks about each', async () => {
  given([submission(), submission({ id: 9, venue: 'RA-L' })], [9, 1], [])
  fireEvent.click(await screen.findByText('2 submissions to look at'))
  expect(screen.getByText('RA-L, AAMAS 2027')).toBeInTheDocument()
  expect(useUIStore.getState()).toMatchObject({
    page: 'submissions',
    submissionId: null,
  })
  const { asked: papers } = useSubmissionList.getState()
  expect(papers.map(({ id }) => id)).toEqual([9, 1])
})

it('asks about one project after the other', async () => {
  given([], [], [asked(1, 'MICCAI 2027'), asked(2, 'ICML 2027')])
  await screen.findByText('MICCAI 2027 closed Dec 21. Did you submit it?')
  fireEvent.click(screen.getByText('Yes'))
  expect(useSubmissionDialog.getState().prefill).toMatchObject({
    title: 'Budgets',
    venue: 'MICCAI 2027',
    submittedOn: '2026-12-21',
    projectId: 1,
    ideaId: 5,
  })
  fireEvent.click(screen.getByText('Not yet'))
  expect(screen.getByText(/^ICML 2027 closed/)).toBeInTheDocument()
  fireEvent.click(screen.getByText("Don't ask again"))
  await waitFor(() => expect(declineSubmission).toHaveBeenCalledWith(2, 5))
})

it('asks about a journal by its target date', async () => {
  given([], [], [{ ...asked(1, 'Neuro Letters'), kind: 'Journal' }])
  const text = 'Neuro Letters, target date Dec 21. Did you submit it?'
  const line = await screen.findByText(text)
  expect(line.className).not.toMatch(/destructive|warning/)
  fireEvent.click(screen.getByText('Yes'))
  expect(useSubmissionDialog.getState().prefill).toMatchObject({
    venue: 'Neuro Letters',
    kind: 'Journal',
    submittedOn: undefined, // the target is not the day it was sent
    projectId: 1,
    ideaId: 5,
  })
  fireEvent.click(screen.getByText('Not yet'))
  expect(screen.queryByText(text)).toBeNull()
})

it('goes on from the paper that was turned down', async () => {
  const project = {
    ...asked(1, 'BETA 2027'),
    previous: { id: 7, venue: 'AAMAS 2027', outcome: 'Rejected' as const },
    author: 'Second' as const,
    isCorresponding: true,
  }
  given([], [], [project])
  fireEvent.click(await screen.findByText('Yes'))
  expect(useSubmissionDialog.getState().prefill).toMatchObject({
    previousId: 7,
    author: 'Second',
    isCorresponding: true,
    title: undefined, // that paper's
  })
})

it('asks about each paper planned for one conference', async () => {
  const one = asked(1, 'BETA 2027')
  const other = { ...one, idea: { id: 6, title: 'Gates' } }
  given([], [], [one, other])
  expect(await screen.findByText('Budgets')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Not yet'))
  expect(screen.getByText('Gates')).toBeInTheDocument()
})
