/**
 * A submission's page against a small backend that answers late: what is
 * typed is kept, points are made of selected words, and a review is shown as
 * the plain text it is.
 */
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import type * as Bindings from '@/lib/tauri-bindings'
import type {
  NewPoint,
  PointChange,
  Review,
  ReviewPoint,
  FoundReview,
  ReviewDraft,
  Submission,
  SubmissionDateInput,
  SubmissionEvent,
} from '@/lib/tauri-bindings'
import {
  act,
  fireEvent,
  render,
  screen,
  cleanup,
  waitForToastsToClose,
  within,
} from '@/test/test-utils'
import { useSubmissionDialog } from '../dialog-store'
import { useUIStore } from '@/store/ui-store'
import { useSubmissionList } from '../list/list-store'
import { keepUnsaved } from './unsaved'
import { SubmissionPage } from './SubmissionPage'

waitForToastsToClose()
// The waits below are of these timers: a busy computer makes no difference.
vi.useFakeTimers({ shouldAdvanceTime: true })
afterAll(() => void vi.useRealTimers())

vi.mock('@tauri-apps/plugin-opener', () => ({
  openUrl: vi.fn().mockResolvedValue(undefined),
}))

const TEXT =
  'The method is sound.\n\n![x](https://example.org/p.png) See https://example.org. No comparison with tuned baselines.'

const db = vi.hoisted(() => ({
  paper: {} as Submission,
  reviews: [] as Review[],
  points: [] as ReviewPoint[],
  notes: [] as unknown[],
  events: [] as SubmissionEvent[],
  dues: [] as (number | null)[], // of the steps changed
  writes: 0, // of dates and steps: each is one Undo
  kept: [] as ReviewDraft[],
  read: [] as ReviewDraft[], // out of a pasted text
  fail: false,
  failAdd: [] as number[], // which calls of addPoint fail
  adds: 0,
}))

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const late = <T,>(run: () => T) => {
    let answer: unknown
    try {
      answer = { status: 'ok', data: structuredClone(run()) }
    } catch (error) {
      answer = { status: 'error', error }
    }
    return new Promise(done => setTimeout(() => done(answer), 30))
  }
  return {
    ...real,
    commands: {
      getToday: () => Promise.resolve('2026-12-28'),
      getSubmission: () => late(() => db.paper),
      listSubmissionEvents: () => late(() => db.events),
      getReviews: () =>
        late(() => ({ reviews: db.reviews, points: db.points })),
      changeSubmission: (_: number, change: Partial<Submission>) =>
        late(() => Object.assign(db.paper, change)),
      noteSubmission: (_: number, noted: unknown) =>
        late(() => {
          db.writes++
          db.notes.push(noted)
          return { submission: db.paper, undo: 7 }
        }),
      sendSubmissionDate: (
        _: number,
        id: number | null,
        date: SubmissionDateInput,
        noted: unknown
      ) =>
        late(() => {
          db.writes++
          if (db.fail) throw { type: 'Invalid', message: 'not on that day' }
          const known = db.paper.dates.find(d => d.id === id)
          const sent = { ...letter(date.day), ...known, ...date }
          db.paper.dates = [...db.paper.dates.filter(d => d !== known), sent]
          db.notes.push(noted)
          return { submission: db.paper, undo: 7 }
        }),
      addPoint: ({ reviewId, title, quote }: NewPoint) =>
        late(() => {
          if (db.failAdd.includes(++db.adds))
            throw { type: 'Database', message: 'busy' }
          const point: ReviewPoint = {
            id: db.points.length + 1,
            reviewId,
            title,
            quote: quote || null,
            state: 'ToDo',
            reply: '',
            sameAs: null,
            run: null,
            taskId: null,
            from: null,
          }
          db.points.push(point)
          return point
        }),
      changePoint: (id: number, change: PointChange) =>
        late(() => {
          if (db.fail) throw { type: 'Database', message: 'disk full' }
          const to = 'asTask' in change ? { taskId: 12 } : change
          return Object.assign(db.points.find(p => p.id === id) ?? {}, to)
        }),
      readReviews: () => late(() => db.read),
      changeReview: (id: number, change: Partial<Review>) =>
        late(() =>
          Object.assign(db.reviews.find(r => r.id === id) ?? {}, change)
        ),
      deleteTaskOfPoint: (id: number) =>
        late(() => {
          Object.assign(db.points.find(p => p.id === id) ?? {}, {
            taskId: null,
          })
          return 4
        }),
      deletePoint: (id: number) =>
        late(() => {
          db.points = db.points.filter(p => p.id !== id)
          return 3
        }),
      addSubmissionDate: (_: number, date: SubmissionDateInput) =>
        late(() => {
          db.writes++
          const added = {
            ...date,
            id: db.paper.dates.length + 1,
            submissionId: 1,
            finishOn: date.day,
            sentBy: null,
          }
          db.paper.dates = [...db.paper.dates, added]
          return added
        }),
      changeSubmissionDate: (id: number, date: SubmissionDateInput) =>
        late(() => {
          db.writes++
          db.paper.dates = db.paper.dates.map(d =>
            d.id === id ? { ...d, ...date } : d
          )
          return null
        }),
      deleteSubmissionDate: (id: number) =>
        late(() => {
          db.paper.dates = db.paper.dates.filter(d => d.id !== id)
          return 4
        }),
      changeSubmissionEvent: (
        id: number,
        date: string,
        decision: string,
        dueAt: number | null
      ) =>
        late(() => {
          db.dues.push(dueAt)
          db.events = db.events.map(e =>
            e.id === id ? { ...e, date, decision } : e
          )
          return null
        }),
      deleteSubmissionEvent: (id: number) =>
        late(() => {
          const gone = db.events.find(e => e.id === id)
          db.events = db.events.filter(e => e.id !== id)
          if (gone?.what === 'RevisionSent') db.paper.round--
          return 8
        }),
      keepReviews: (_: number, added: ReviewDraft[], found: FoundReview[]) =>
        late(() => {
          db.kept.push(...added)
          for (const { review, changes } of found)
            Object.assign(
              db.reviews.find(r => r.id === review) ?? {},
              ...changes
            )
          return 9
        }),
      listJobIdeas: () => late(() => []),
    },
  }
})

const settle = (ms = 200) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

beforeEach(async () => {
  db.events = []
  db.dues = []
  db.writes = 0
  db.kept = []
  db.read = []
  db.fail = false
  db.failAdd = []
  db.adds = 0
  db.notes = []
  db.points = []
  db.reviews = [
    {
      id: 1,
      round: 0,
      reviewer: 'Reviewer 1',
      recommendation: '',
      score: 5,
      scoreBefore: 4,
      confidence: 3,
      confidenceMax: 5,
      text: TEXT,
      isMeta: false,
    },
  ]
  db.paper = {
    id: 1,
    title: 'Learned message budgets',
    venue: 'AAMAS 2027',
    kind: 'Conference',
    publisher: 'OpenReview',
    number: '482',
    site: 'openreview.net/forum',
    idea: null,
    projectId: null,
    previous: null,
    next: null,
    author: 'First',
    isCorresponding: false,
    submittedOn: '2026-10-08',
    stage: 'ReviewsOut',
    stageSince: '2026-12-20',
    round: 0,
    outcome: null,
    decision: '',
    dates: [],
    needs: 'Reply',
    dueAt: null,
    finishOn: null,
    withCoauthor: false,
    isMyTurn: true,
    counts: true,
    notedAt: Date.UTC(2026, 11, 20, 12),
    lookOn: null,
    wroteEditorOn: null,
    reviewsOn: null,
    decisionFrom: null,
    decisionTo: null,
    reviewsIn: null,
    reviewsOf: null,
    scores: [{ reviewer: 'Reviewer 1', score: 5, before: 4 }],
    average: 5,
    scoreMax: 10,
    overall: null,
    overallMax: null,
    note: '',
    taskId: null,
    plannedFor: null,
    points: 0,
    pointsDone: 0,
  }
  localStorage.clear()
  useUIStore.setState({ page: 'submissions', submissionId: 1 })
  useSubmissionList.setState({ asked: [] })
  open()
  await settle()
})

const open = () =>
  render(
    <>
      <SubmissionPage id={1} />
      <Toaster />
    </>
  )

const review = () => screen.getByRole('article', { name: 'Reviewer 1' })

async function selectWords(words: string) {
  const text = [...review().querySelectorAll('span')]
    .flatMap(e => [...e.childNodes])
    .find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.includes(words))
  if (!text) throw Error('not in the review')
  const range = document.createRange()
  const from = text.textContent?.indexOf(words) ?? 0
  range.setStart(text, from)
  range.setEnd(text, from + words.length)
  getSelection()?.removeAllRanges()
  getSelection()?.addRange(range)
  fireEvent(document, new Event('selectionchange'))
  await settle(20)
}

it('shows a review as plain text, without links or pictures', () => {
  expect(review().textContent).toContain('![x](https://example.org/p.png)')
  expect(review().querySelector('a, img')).toBeNull()
  expect(screen.getAllByText('was 4').length).toBeGreaterThan(0)
})

it('makes a point of selected words with P, and once only', async () => {
  // jsdom lays nothing out and does not scroll.
  Element.prototype.scrollIntoView = () => undefined
  Range.prototype.getClientRects = () =>
    [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList
  await selectWords('tuned base')
  expect(screen.getByRole('button', { name: /Make a point/ })).toBeVisible()
  fireEvent.keyDown(document.body, { key: 'p' })
  await settle()
  expect(db.points).toMatchObject([{ quote: 'tuned baselines', reviewId: 1 }])
  expect(review().querySelector('[data-passage="1"]')).toHaveTextContent(
    'tuned baselines'
  )
  expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveFocus()
  await selectWords('tuned base')
  fireEvent.keyDown(document.body, { key: 'p' })
  await settle()
  expect(db.points).toHaveLength(1)
})

async function ownPoint() {
  const line = screen.getByRole('textbox', { name: /point of your own/ })
  fireEvent.change(line, { target: { value: 'Report the seeds' } })
  fireEvent.keyDown(line, { key: 'Enter' })
  await settle()
  return screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Reply' })
}

it('saves a reply when the typing rests, and what is typed meanwhile', async () => {
  const reply = await ownPoint()
  reply.focus()
  fireEvent.change(reply, { target: { value: 'We ran ' } })
  await settle(815) // being saved
  fireEvent.change(reply, { target: { value: 'We ran five' } })
  await settle()
  expect(db.points[0]?.reply).toBe('We ran ')
  expect(reply.value).toBe('We ran five')
  await settle(900)
  expect(db.points[0]?.reply).toBe('We ran five')
})

it('keeps a reply that could not be saved, and tries again', async () => {
  const reply = await ownPoint()
  db.fail = true
  fireEvent.change(reply, { target: { value: 'unlucky' } })
  fireEvent.blur(reply)
  await settle()
  expect(reply.value).toBe('unlucky')
  db.fail = false
  fireEvent.click(await screen.findByText('Try again'))
  await settle()
  expect(db.points[0]?.reply).toBe('unlucky')
})

it("offers to undo the deletion of a point's task", async () => {
  await ownPoint()
  fireEvent.click(screen.getByText('Make it a task'))
  await settle()
  fireEvent.keyDown(screen.getByText('A task'), { key: 'Enter' })
  fireEvent.click(await screen.findByText('Delete the task'))
  await settle()
  expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible()
  expect(screen.getByText('Make it a task')).toBeVisible()
  toast.dismiss() // the next test looks for its own
  await settle()
})

const bar = () =>
  within(
    screen
      .getAllByRole('list')
      .find(list => list.tagName === 'UL') as HTMLElement
  )

it('hands the turn back', async () => {
  fireEvent.click(bar().getByRole('button', { name: 'Mark rebuttal as sent' }))
  await settle()
  // The same message as from the list, with its Undo.
  expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible()
  expect(db.notes).toEqual([
    { step: { type: 'ReplySent' }, since: null, lookOn: '2027-01-11' },
  ])
})

it('asks what the site says, on a click and on coming back from it', async () => {
  const question = () => screen.queryByRole('group', { name: /now\?$/ })
  const button = () => screen.getByRole('button', { name: 'Note the status' })
  expect(question()).toBeNull()
  fireEvent.click(button())
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(question()).toBeNull()
  await settle(50)
  expect(button()).toHaveFocus()

  fireEvent.click(screen.getByRole('button', { name: 'Open site' }))
  expect(question()).toBeNull()
  fireEvent.focus(window)
  expect(await screen.findByRole('button', { name: 'Cancel' })).toBeVisible()
  fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), {
    key: 'Escape',
  })
  expect(question()).toBeNull()
})

it('saves on the next start what was typed just before quitting', async () => {
  const reply = await ownPoint()
  reply.focus()
  fireEvent.change(reply, { target: { value: 'the last words' } })
  // The process is gone: no timer, no blur, nothing of the page is left.
  const left = { ...localStorage }
  db.fail = true
  cleanup()
  await settle()
  expect(db.points[0]?.reply).toBe('')
  db.fail = false
  Object.entries(left).forEach(([key, text]) =>
    localStorage.setItem(key, String(text))
  )
  open()
  await settle(400)
  expect(db.points[0]?.reply).toBe('the last words')
  cleanup()
  open()
  await settle()
  expect(Object.keys(localStorage)).toHaveLength(0)
})

it('marks the passage of a point again once the text is back', async () => {
  db.points = [
    {
      id: 1,
      reviewId: 1,
      title: 'Baselines',
      quote: null,
      state: 'ToDo',
      reply: '',
      sameAs: null,
      run: null,
      taskId: null,
      from: null,
    },
  ]
  cleanup()
  open()
  await settle()
  Range.prototype.getClientRects = () =>
    [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList
  fireEvent.click(screen.getByRole('button', { name: /1\. Baselines/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Mark its passage' }))
  await selectWords('tuned baselines')
  fireEvent.click(screen.getByRole('button', { name: /Mark as its passage/ }))
  await settle()
  expect(db.points).toMatchObject([{ quote: 'tuned baselines' }])
})

it('adds each numbered item once, also when one fails', async () => {
  cleanup()
  db.reviews = db.reviews.map(r => ({ ...r, text: '1. One\n2. Two\n3. Three' }))
  // The second fails for a moment; the third twice, and is tried again.
  db.failAdd = [2, 4, 5]
  open()
  await settle()
  fireEvent.click(screen.getByRole('button', { name: /3 numbered items/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Make 3 points' }))
  await settle(500)
  expect(db.points.map(p => p.quote)).toEqual(['One', 'Two'])
  fireEvent.click(await screen.findByText('Try again'))
  await settle(300)
  expect(db.points.map(p => p.quote)).toEqual(['One', 'Two', 'Three'])
})

it('keeps no copy of a reply that is saved, or as it was', async () => {
  const reply = await ownPoint()
  reply.focus()
  fireEvent.change(reply, { target: { value: 'x' } })
  expect(localStorage).toHaveLength(1)
  fireEvent.change(reply, { target: { value: '' } })
  expect(localStorage).toHaveLength(0)
  fireEvent.change(reply, { target: { value: 'kept' } })
  fireEvent.blur(reply)
  await settle()
  expect(db.points[0]?.reply).toBe('kept')
  expect(localStorage).toHaveLength(0)
})

it('never puts a kept copy over something newer', async () => {
  await ownPoint()
  cleanup()
  const first = db.points[0]
  if (!first) throw Error('no point')
  first.reply = 'from a backup'
  keepUnsaved(1, first.id, 'typed long ago', 'before')
  open()
  await settle()
  expect(db.points[0]?.reply).toBe('from a backup')
  expect(localStorage).toHaveLength(0)
  cleanup()
  // Typed on while a save was on its way, which came through.
  keepUnsaved(1, first.id, 'more', 'before')
  keepUnsaved(1, first.id, 'more and more', 'from a backup')
  open()
  await settle(300)
  expect(db.points[0]?.reply).toBe('more and more')
  expect(localStorage).toHaveLength(0)
})

it('lets the copy go with its point', async () => {
  const reply = await ownPoint()
  db.fail = true
  fireEvent.change(reply, { target: { value: 'unlucky' } })
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await settle(300)
  expect(db.points).toHaveLength(0)
  expect(localStorage).toHaveLength(0)
})

it('goes on to another venue as the list does', async () => {
  cleanup()
  Object.assign(db.paper, {
    stage: 'Decided',
    outcome: 'Rejected',
    needs: 'ChooseNext',
  })
  open()
  await settle()
  fireEvent.click(screen.getByRole('button', { name: /^Submit elsewhere/ }))
  expect(useSubmissionDialog.getState().prefill).toMatchObject({
    previousId: 1,
    title: 'Learned message budgets',
  })
  act(() => useSubmissionDialog.getState().close())
})

it('keeps offering the numbered items that are no points yet', async () => {
  cleanup()
  const text = 'Strengths\n1. Clear\n2. Short\n\nWeaknesses\n1. One\n2. Two'
  db.reviews = db.reviews.map(r => ({ ...r, text }))
  open()
  await settle()
  fireEvent.click(screen.getByRole('button', { name: /2 numbered items/ }))
  expect(screen.queryByText('Clear')).toBeNull()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Two' }))
  fireEvent.click(screen.getByRole('button', { name: 'Make 1 point' }))
  await settle(300)
  expect(db.points.map(p => p.quote)).toEqual(['One'])
  expect(screen.getByRole('button', { name: /1 numbered item/ })).toBeVisible()
})

it('refuses a score above the highest', async () => {
  const [score] = screen.getAllByRole('button', { name: /score of Reviewer 1/ })
  if (!score) throw Error('no score')
  fireEvent.click(score)
  const field = screen.getByRole('textbox', { name: 'Score out of 10' })
  fireEvent.change(field, { target: { value: '12' } })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(screen.getByText('The highest score is 10.')).toBeVisible()
  fireEvent.change(field, { target: { value: '7' } })
  fireEvent.keyDown(field, { key: 'Enter' })
  await settle()
  expect(db.reviews[0]?.score).toBe(7)
})

it('asks for the date first, and never takes half of one', async () => {
  const [first] = screen.getAllByRole('button', { name: 'Set date' })
  if (!first) throw Error('no button')
  fireEvent.click(first)
  const field = await screen.findByRole('textbox', { name: 'Day and hour' })
  const keep = () =>
    screen
      .getAllByRole('button', { name: 'Set date' })
      .find(b => b.getAttribute('type') === 'submit') as HTMLElement
  fireEvent.change(field, { target: { value: 'Jan 5 04:' } })
  fireEvent.blur(field)
  expect(screen.getByText(/^Not a date/)).toBeVisible()
  fireEvent.click(keep())
  await settle()
  expect(db.paper.dueAt).toBeNull()
  fireEvent.change(field, { target: { value: 'Jan 5 04:00 AoE' } })
  expect(field).toHaveValue('Jan 5 04:00')
  expect(screen.getByRole('radio', { name: 'Anywhere on Earth' })).toBeChecked()
  fireEvent.click(keep())
  await settle()
  expect(db.paper.dueAt).toBe(Date.UTC(2027, 0, 5, 16))
})

it('says what a pasted review lacks, and splits it at the cursor', async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Paste reviews' }))
  const paste = screen.getByRole('textbox', { name: 'Paste reviews' })
  fireEvent.change(paste, { target: { value: 'First one. Second one.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Read reviews' }))
  await settle()
  const name = () => screen.getAllByRole('textbox', { name: 'Reviewer' })
  expect(name()[0]).toHaveValue('Reviews')
  fireEvent.change(name()[0] as HTMLElement, { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Keep 1 review' }))
  expect(screen.getByText(/^Give it a name/)).toBeVisible()
  expect(name()[0]).toHaveFocus()

  const text = screen.getByDisplayValue<HTMLTextAreaElement>(/First one/)
  text.setSelectionRange(0, 0)
  fireEvent.click(screen.getByRole('button', { name: 'Split here' }))
  expect(screen.getByText(/^Give it a name/)).toBeVisible()
  text.setSelectionRange(11, 11)
  fireEvent.click(screen.getByRole('button', { name: 'Split here' }))
  expect(screen.getByDisplayValue('First one.')).toBeVisible()
  expect(screen.getByDisplayValue('Second one.')).toBeVisible()
})

it('shows a meta review last, with its score as the overall one', async () => {
  cleanup()
  const [one] = db.reviews
  if (!one) throw Error('no review')
  const meta = { ...one, id: 9, reviewer: 'Area chair', score: 3, isMeta: true }
  db.reviews = [meta, one]
  open()
  await settle()
  const names = screen
    .getAllByRole('article')
    .map(e => e.ariaLabel ?? e.getAttribute('aria-label'))
  expect(names).toEqual(['Reviewer 1', 'Area chair'])
  const group = screen.getByRole('group', { name: 'Overall score' })
  expect(group).toHaveTextContent('3 of 10')
  expect(
    screen.getByRole('group', { name: 'Reviewers' })
  ).not.toHaveTextContent('3')
})

// ---------------------------------------------------------------------------
// Dates, rounds and decisions

/** The page again with the paper as it is told here. */
async function given(
  paper: Partial<Submission>,
  events: SubmissionEvent[] = []
) {
  cleanup()
  Object.assign(db.paper, paper)
  db.events = events
  open()
  await settle()
}
const dates = () => within(screen.getByRole('region', { name: 'Dates' }))
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })

it('sets a date before the venue asks for it, with or without an hour', async () => {
  await given({ stage: 'Submitted', needs: null })
  fireEvent.click(
    dates().getByRole('button', { name: 'Set the date: Rebuttal due' })
  )
  type('Day and hour', 'Jan 30')
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await settle()
  expect(db.paper.dates).toMatchObject([
    { kind: 'Reply', name: '', day: '2027-01-30', dueAt: null, doneOn: null },
  ])
  fireEvent.click(dates().getByRole('button', { name: 'Change Rebuttal due' }))
  expect(screen.getByRole('textbox', { name: 'Day and hour' })).toHaveValue(
    'Jan 30'
  )
  type('Day and hour', 'Jan 30 04:00')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(db.paper.dates[0]?.dueAt).toBe(new Date(2027, 0, 30, 4).getTime())
})

it("adds, ticks and deletes a date of the user's own", async () => {
  await given({ stage: 'Submitted', needs: null })
  fireEvent.click(screen.getByRole('button', { name: 'Add a date' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(screen.getByText(/^Say what it is/)).toBeVisible()
  type('Name', 'Visa letter')
  type('Day and hour', 'Feb 3')
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await settle()
  expect(db.paper.dates).toMatchObject([{ kind: 'Other', name: 'Visa letter' }])
  fireEvent.click(
    dates().getByRole('button', { name: 'Mark as done: Visa letter' })
  )
  await settle()
  expect(db.paper.dates[0]?.doneOn).toBe('2026-12-28')
  fireEvent.click(
    dates().getByRole('button', { name: 'Take back: Visa letter' })
  )
  await settle()
  expect(db.paper.dates[0]?.doneOn).toBeNull()
  fireEvent.click(dates().getByRole('button', { name: 'Change Visa letter' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await settle()
  expect(db.paper.dates).toEqual([])
  expect(screen.getByText('Deleted "Visa letter"')).toBeVisible()
})

it('takes a typed name for what the venue calls it', async () => {
  const add = async (day: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Add a date' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Response letter sent' })
    )
    expect(screen.queryByRole('button', { name: 'Reply due' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Already done' })).toBeChecked()
    type('Day and hour', day)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await settle(300)
  }
  await given({ kind: 'Journal', stage: 'InReview', needs: null }, [
    step(9, 'InReview'),
  ])
  await add('Nov 3, 2026') // before the last step: a round that is over
  expect(db.notes).toEqual([])
  expect(db.paper.dates).toMatchObject([
    { kind: 'Revise', name: '', day: '2026-11-03', doneOn: '2026-11-03' },
  ])
  await add('Nov 12, 2026')
  expect(db.notes).toMatchObject([
    { step: { type: 'RevisionSent' }, since: '2026-11-12' },
  ])
  expect(db.paper.dates).toHaveLength(1)
})

it('notes the sending of a new date with the day it was due', async () => {
  await given({ kind: 'Journal', stage: 'InReview', needs: null })
  const setDate = () =>
    fireEvent.click(
      dates().getByRole('button', { name: 'Set the date: Response letter due' })
    )
  setDate()
  type('Day and hour', 'Jan 10')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Already done' }))
  type('Day and hour', 'Jan 10, 2027')
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await settle(300)
  expect(db.paper.dates).toMatchObject([{ day: '2027-01-10', doneOn: null }])
  expect(db.notes).toMatchObject([
    { step: { type: 'RevisionSent' }, since: '2026-12-28' },
  ])
  expect(db.writes).toBe(1) // one Undo takes both back
})

it('changes the day a letter was due and sends it at once, or neither', async () => {
  const away = { kind: 'Journal', stage: 'InReview', needs: null } as const
  await given({ ...away, dates: [letter('2027-02-26')] })
  fireEvent.click(dates().getByRole('button', { name: /^Change Response/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Already done' }))
  type('Day and hour', 'Jan 10, 2027')
  db.fail = true
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle(300)
  expect(screen.getByText(/ot on that day/)).toBeVisible()
  expect(db.paper.dates).toMatchObject([{ day: '2027-02-26' }])
  db.fail = false
  db.writes = 0
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle(300)
  expect(db.paper.dates).toMatchObject([{ day: '2027-01-10' }])
  expect(db.notes).toMatchObject([
    { step: { type: 'RevisionSent' }, since: '2026-12-28' },
  ])
  expect(db.writes).toBe(1)
})

it('forgets what was typed once it is kept', async () => {
  await given({ needs: null, stage: 'InReview' })
  const open = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Add a date' }))
  open()
  type('Name', 'Grant')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Already done' }))
  type('Day and hour', 'Dec 20')
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await settle(300)
  open()
  expect(screen.getByRole('textbox', { name: 'Day and hour' })).toHaveValue('')
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('')
})

it('changes the day and the decision of a step', async () => {
  const event = {
    id: 5,
    date: '2026-12-20',
    what: 'RevisionAsked',
    detail: '',
    decision: '',
  }
  await given({ kind: 'Journal', stage: 'Revision', needs: 'Revise' }, [event])
  fireEvent.click(
    dates().getByRole('button', { name: 'Change Revision asked for' })
  )
  fireEvent.click(screen.getByRole('button', { name: 'Major revision' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(db.events).toMatchObject([
    { date: '2026-12-20', decision: 'Major revision' },
  ])
  expect(dates().getByText('Major revision')).toBeVisible()
})

const step = (id: number, what: string, detail = '', decision = '') => ({
  id,
  what,
  detail,
  decision,
  date: `2026-11-${String(id).padStart(2, '0')}`,
})
const FOUR_ROUNDS = [
  step(1, 'Submitted'),
  step(2, 'RevisionAsked', '', 'Major revision'),
  step(3, 'RevisionSent', 'R1'),
  step(4, 'RevisionAsked', '', 'Second look'),
  step(5, 'RevisionSent', 'R2'),
  step(6, 'RevisionAsked', '', 'Minor revision'),
  step(7, 'RevisionSent', 'R3'),
]
const atJournal = () =>
  given(
    { kind: 'Journal', stage: 'InReview', needs: null, round: 3 },
    FOUR_ROUNDS
  )

it('deletes a step from its row, and folds the rounds as they were', async () => {
  await atJournal()
  const round = (name: RegExp) => dates().getByRole('button', { name })
  fireEvent.click(round(/^R1/))
  const [sent] = dates().getAllByRole('button', {
    name: 'Change Response letter sent',
  })
  if (sent) fireEvent.click(sent)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await settle()
  expect(db.events.map(e => e.id)).toEqual([1, 2, 3, 4, 6, 7])
  expect(screen.getByText('Deleted "Response letter sent, R2"')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Dates' })).toHaveFocus()
  // R1 has taken in what was R2, and is still open; the first round is not.
  expect(round(/^R1/)).toHaveAttribute('aria-expanded', 'true')
  expect(dates().getByText('Second look')).toBeVisible()
  expect(dates().getByText('Minor revision')).toBeVisible()
  expect(round(/^First round/)).toHaveAttribute('aria-expanded', 'false')
})

it('deletes any line of the history but the first, once per click', async () => {
  await atJournal()
  fireEvent.click(screen.getByText('2 older'))
  const cross = (name: string) =>
    screen.queryByRole('button', { name: `Delete: ${name}` })
  expect(cross('Submitted')).toBeNull()
  const sent = cross('Response letter sent, R3')
  if (!sent) throw Error('no cross')
  fireEvent.click(sent, { detail: 1 })
  fireEvent.click(sent, { detail: 2 })
  expect(cross('Minor revision')).toHaveFocus()
  await settle()
  expect(db.events.map(e => e.id)).toEqual([1, 2, 3, 4, 5, 6])
  expect(screen.getByText('Deleted "Response letter sent, R3"')).toBeVisible()
})

it('takes a score without a text', async () => {
  await given({ needs: null, stage: 'InReview' })
  fireEvent.click(screen.getByRole('button', { name: 'Add a reviewer' }))
  const add = () => screen.getAllByRole('button', { name: 'Add a reviewer' })
  fireEvent.click(add().at(-1) as HTMLElement)
  expect(screen.getByText('Type a score or a recommendation.')).toBeVisible()
  type('Recommendation', 'Weak accept')
  type('Score', '7')
  fireEvent.click(add().at(-1) as HTMLElement)
  await settle()
  expect(db.kept).toMatchObject([
    {
      reviewer: 'Reviewer 2',
      score: 7,
      recommendation: 'Weak accept',
      text: '',
    },
  ])
})

it('shows the dates while a revision is due, until the user folds them', async () => {
  await given({ kind: 'Journal', stage: 'Revision', needs: 'Revise' })
  const fold = () => screen.getByRole('button', { name: /^Scores, dates/ })
  expect(screen.getByText('Response letter due')).toBeVisible()
  fireEvent.click(fold())
  cleanup()
  open()
  await settle()
  expect(fold()).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(fold())
  expect(fold()).toHaveAttribute('aria-expanded', 'true')
})

it('takes a day without a year for the last one of something that is done', async () => {
  await given({ stage: 'Submitted', needs: null })
  fireEvent.click(screen.getByRole('button', { name: 'Add a date' }))
  type('Name', 'Grant')
  type('Day and hour', 'dec 5')
  expect(screen.getByText(/December 5, 2027/)).toBeVisible()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Already done' }))
  expect(screen.getByText(/December 5, 2026/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await settle()
  expect(db.paper.dates).toMatchObject([
    { name: 'Grant', day: '2026-12-05', doneOn: '2026-12-05' },
  ])
})

it('leaves the day of a date that is done early', async () => {
  const day = '2027-01-05'
  await given({
    stage: 'Submitted',
    needs: null,
    dates: [
      {
        id: 1,
        submissionId: 1,
        kind: 'Other',
        name: 'Registration',
        day,
        dueAt: null,
        finishOn: day,
        doneOn: null,
        sentBy: null,
      },
    ],
  })
  fireEvent.click(dates().getByRole('button', { name: 'Change Registration' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Already done' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(db.paper.dates).toMatchObject([{ day, doneOn: '2026-12-28' }])
})

const letter = (day: string, more = {}) => ({
  id: 1,
  submissionId: 1,
  kind: 'Revise' as const,
  name: '',
  day,
  dueAt: null,
  finishOn: day,
  doneOn: null,
  sentBy: null,
  ...more,
})

it('sends a letter that nothing asked for, from the bar and its form', async () => {
  const away = { kind: 'Journal', stage: 'InReview', needs: null } as const
  await given({ ...away, dates: [letter('2027-02-26')] })
  fireEvent.click(bar().getByRole('button', { name: /^Mark re.* as sent$/ }))
  await settle()
  fireEvent.click(dates().getByRole('button', { name: /^Change Response/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Already done' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(db.notes).toMatchObject([
    { step: { type: 'RevisionSent' }, since: null },
    { step: { type: 'RevisionSent' }, since: '2026-12-28' },
  ])
})

it('has a row for each thing in the bar, with its own buttons', async () => {
  await given({
    kind: 'Journal',
    stage: 'Revision',
    needs: 'Revise',
    dueAt: new Date(2027, 0, 19, 23, 59).getTime(),
    finishOn: '2027-01-19',
    withCoauthor: true,
    dates: [letter('2027-01-02', { kind: 'Other', name: 'Copyright form' })],
  })
  const rows = bar().getAllByRole('listitem')
  const names = rows.map(row =>
    within(row)
      .getAllByRole('button')
      .map(b => b.textContent)
  )
  expect(names[0]).toEqual(['Mark as done'])
  expect(names[1]).toHaveLength(2)
  expect(rows[1]).toHaveTextContent(/^Coauthor: response letter due Jan 19/)
})

it('keeps the due date of a step when only its words or its day change', async () => {
  const detail = '2027-01-05 04:00'
  const asked = step(2, 'RevisionAsked', detail, 'Minor revision')
  await given({ kind: 'Journal', stage: 'Revision', needs: 'Revise' }, [
    asked,
    step(3, 'DueAt', detail),
  ])
  const line = (name: RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }))
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await settle()
  }
  line(/^Minor revision, response/)
  fireEvent.click(screen.getByRole('button', { name: 'Major revision' }))
  await save()
  const pickDay = () => {
    fireEvent.click(screen.getByRole('button', { name: /^Nov \d/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Yesterday' }))
  }
  line(/^Major revision, response/)
  pickDay()
  await save()
  line(/^Due date set/) // it asked for nothing itself
  pickDay()
  await save()
  const due = new Date(2027, 0, 5, 4).getTime()
  expect(db.dues).toEqual([due, due, null])
  expect(db.events[0]).toMatchObject({
    date: '2026-12-27',
    decision: 'Major revision',
  })
})

it('saves a decision by its button only, and keeps what was typed', async () => {
  await given({ outcome: 'Rejected', stage: 'Decided', needs: null })
  const fact = screen.getByRole('button', { name: 'Change the decision' })
  expect(fact).toHaveTextContent('Rejected')
  const words = () =>
    screen.queryByRole('textbox', { name: /in the words of the venue/ })
  fireEvent.click(fact)
  fireEvent.change(words() as HTMLElement, { target: { value: 'Desk reject' } })
  fireEvent.click(fact) // closes it
  await settle()
  expect(words()).toBeNull()
  expect(db.paper.decision).toBe('')
  fireEvent.click(fact)
  expect(words()).toHaveValue('Desk reject')
  fireEvent.keyDown(words() as HTMLElement, { key: 'Escape' })
  await settle()
  fireEvent.click(fact)
  expect(words()).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: 'Desk reject' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(db.paper.decision).toBe('Desk reject')
  expect(screen.getByText('Decision: Desk reject')).toBeVisible()
})

it('takes from when to when the venue decides in one form', async () => {
  await given({ needs: null, stage: 'InReview' })
  fireEvent.click(
    dates().getByRole('button', { name: 'Change when the decision comes' })
  )
  type('From', 'Jan 25')
  type('To (optional)', 'jan')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByText(/^Not a day/)).toBeVisible()
  type('To (optional)', 'Jan 22')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(db.paper).toMatchObject({ decisionOn: ['2027-01-22', '2027-01-25'] })
})

it('gives a pasted text to the reviewer whose score is here', async () => {
  const [one] = db.reviews
  if (!one) throw Error('no review')
  db.reviews = [{ ...one, text: '', confidence: null, score: 5 }]
  await given({})
  db.read = [
    {
      reviewer: 'Reviewer Zq1',
      recommendation: 'Accept',
      isMeta: false,
      score: 6,
      scoreMax: null,
      confidence: 4,
      confidenceMax: 5,
      text: 'Fine.',
    },
  ]
  fireEvent.click(screen.getByRole('button', { name: 'Paste reviews' }))
  type('Paste reviews', 'x')
  fireEvent.click(screen.getByRole('button', { name: 'Read reviews' }))
  await settle()
  expect(screen.getByText(/has the score 5, the text says 6/)).toBeVisible()
  expect(screen.getByText('Name becomes Reviewer Zq1')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Keep 1 review' }))
  await settle(400)
  expect(db.kept).toEqual([])
  expect(db.reviews).toMatchObject([
    {
      reviewer: 'Reviewer Zq1',
      text: 'Fine.',
      score: 5,
      recommendation: 'Accept',
    },
  ])
})
