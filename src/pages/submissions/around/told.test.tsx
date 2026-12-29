import { beforeEach, expect, it, vi } from 'vitest'
import { toast, Toaster } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { submissionKeys } from '@/api/submissions'
import { commands, type Step, type Submission } from '@/lib/tauri-bindings'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { useNote } from '../list/use-note'
import { submission } from './test-submission'
import { useSubmissionNotices } from './use-submission-news'

const ok = (data: unknown) => vi.fn().mockResolvedValue({ status: 'ok', data })
const waiting = submission({ id: 1, notedAt: 1000 })
const accepted = submission({
  id: 1,
  notedAt: 2000,
  outcome: 'Accepted',
  needs: 'SendFinal',
})
const ACCEPTED: Step = { type: 'Accepted', dueAt: null, decision: '' }

waitForToastsToClose()
beforeEach(() => {
  vi.clearAllMocks()
  toast.dismiss()
})

let now: Submission[] = [] // what the next reading of the list gives

function Paper({ step }: { step: Step }) {
  useSubmissionNotices()
  const client = useQueryClient()
  const { send } = useNote(waiting)
  return (
    <>
      <button onClick={() => void send(step, 'It is said', { lookOn: null })}>
        note
      </button>
      <button onClick={() => client.setQueryData(submissionKeys.list, now)}>
        read
      </button>
    </>
  )
}

/** Notes `step`, which leaves the paper as `after`. */
async function note(step: Step, after: Submission) {
  Object.assign(commands, {
    getToday: () => Promise.resolve('2026-12-28'),
    listSubmissions: ok([waiting]),
    noteSubmission: ok({ submission: after, undo: 7 }),
  })
  render(
    <>
      <Paper step={step} />
      <Toaster />
    </>
  )
  await waitFor(() => expect(commands.listSubmissions).toHaveBeenCalled())
  Object.assign(commands, { listSubmissions: ok([after]) })
  fireEvent.click(screen.getByText('note'))
  await screen.findByText('It is said')
}
const isNow = (all: Submission[]) => {
  now = all
  fireEvent.click(screen.getByText('read'))
}
const isGone = () =>
  waitFor(() => expect(screen.queryByText('It is said')).toBeNull())

it('takes "Accepted" away with the step it is about', async () => {
  await note(ACCEPTED, accepted)
  isNow([waiting])
  await isGone()
})

it('takes it away with the paper', async () => {
  await note(ACCEPTED, accepted)
  isNow([])
  await isGone()
})

it('leaves it while more is noted, and while it is still so', async () => {
  await note(ACCEPTED, accepted)
  isNow([{ ...accepted, notedAt: 3000, needs: null, note: 'x' }])
  await act(() => new Promise(done => setTimeout(done, 400)))
  expect(screen.getByText('It is said')).toBeInTheDocument()
  // The acceptance alone is deleted, a later look is not.
  isNow([{ ...waiting, notedAt: 3000 }])
  await isGone()
})

it('takes what a coauthor has away once they have it no more', async () => {
  const theirs = { ...waiting, needs: 'Reply', withCoauthor: true } as const
  await note({ type: 'Coauthor', hasIt: true }, theirs)
  isNow([{ ...theirs, withCoauthor: false }])
  await isGone()
})
