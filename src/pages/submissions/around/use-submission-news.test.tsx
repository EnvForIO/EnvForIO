import { useQueryClient } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { toast, Toaster } from 'sonner'
import { submissionKeys } from '@/api/submissions'
import { commands, type Submission } from '@/lib/tauri-bindings'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { submission } from './test-submission'
import { useSubmissionNotices } from './use-submission-news'

const idea = {
  id: 5,
  title: 'Budgets',
  status: 'Submitted',
  tags: [],
}
const ok = (data: unknown) => vi.fn().mockResolvedValue({ status: 'ok', data })
const updateIdea = ok(idea)
const its = { idea: { id: 5, title: 'Budgets' } as Submission['idea'] }
const toSend = submission({ ...its, outcome: 'Accepted', needs: 'SendFinal' })

waitForToastsToClose()
beforeEach(() => {
  vi.clearAllMocks()
  toast.dismiss()
  Object.assign(commands, {
    getIdea: ok(idea),
    updateIdea,
    listSubmissions: ok([toSend]),
  })
})

/** Notes `after` with a click, as a step on the page of the paper does. */
function Noted({ after }: { after: Submission[] }) {
  useSubmissionNotices()
  const client = useQueryClient()
  return (
    <button
      onClick={() =>
        client.setQueryData(submissionKeys.list, old => (old ? after : old))
      }
    >
      note
    </button>
  )
}

async function note(after: Submission[]) {
  render(
    <>
      <Noted after={after} />
      <Toaster />
    </>
  )
  await waitFor(() => expect(commands.listSubmissions).toHaveBeenCalled())
  await new Promise(done => setTimeout(done, 20)) // the list is there
  fireEvent.click(screen.getByText('note'))
}

it('offers Done after the final version, and sets it only when asked', async () => {
  await note([{ ...toSend, needs: null }])
  const set = await screen.findByText('Set to Done')
  expect(updateIdea).not.toHaveBeenCalled()
  fireEvent.click(set)
  await waitFor(() =>
    expect(updateIdea).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ status: 'Done' })
    )
  )
})

it('says nothing of another change, nor of one added with its outcome', async () => {
  const added = submission({
    ...its,
    id: 2,
    outcome: 'Rejected',
    counts: false,
  })
  await note([{ ...toSend, note: 'x' }, added])
  await new Promise(done => setTimeout(done, 50))
  expect(commands.getIdea).not.toHaveBeenCalled()
})

it('offers Submitted for one added to an idea still at Writing', async () => {
  Object.assign(commands, { getIdea: ok({ ...idea, status: 'Writing' }) })
  await note([toSend, submission({ ...its, id: 2 })])
  expect(await screen.findByText('Set to Submitted')).toBeInTheDocument()
})
