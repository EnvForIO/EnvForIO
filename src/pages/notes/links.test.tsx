import { useState } from 'react'
import { toast } from 'sonner'
import { beforeEach, expect, it, vi } from 'vitest'
import { countHeadingLinks, updateHeadingLinks } from '@/api/note-links'
import { headingOf } from '@/lib/note-path'
import {
  commands,
  type HeadingChange,
  type LinkedMention,
  type UnlinkedNotes,
} from '@/lib/tauri-bindings'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { headingChanged } from './heading-changed'
import { UnlinkedMentions } from './UnlinkedMentions'

vi.mock('sonner', () => ({
  Toaster: () => null,
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  }),
}))

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })
const place = (line: string, nth = 0) => ({ line, at: 0, nth })
const linked: LinkedMention = {
  path: 'a/x.md',
  place: place('[[Plan]] one'),
  before: 'Plan one',
}

beforeEach(() => {
  // What a test before left open, as after its time.
  for (const [, how] of vi.mocked(toast).mock.calls)
    (how as Told | undefined)?.onAutoClose?.()
  vi.clearAllMocks()
  Object.assign(commands, {
    linkMention: vi.fn().mockResolvedValue(ok(linked)),
    unlinkMention: vi.fn().mockResolvedValue(ok(null)),
    countHeadingLinks: vi.fn().mockResolvedValue(ok({ links: 3, headings: 1 })),
    updateHeadingLinks: vi
      .fn()
      .mockResolvedValue(ok({ links: 3, notRelinked: [] })),
  })
})

interface Told {
  id?: string
  onAutoClose?: () => void
  action: { label: string; onClick: () => void }
}
const lastToast = () => {
  const [text, how] = vi.mocked(toast).mock.lastCall ?? []
  return { text, how: how as unknown as Told }
}

// ---------------------------------------------------------------------------
// Named without a link

const said = (line: string, nth = 0) => ({
  sentence: [
    { text: 'Plan', hit: true },
    { text: line.slice(4), hit: false },
  ],
  place: place(line, nth),
})
const found: UnlinkedNotes = {
  notes: [
    { path: 'a/x.md', mentions: [said('Plan one'), said('Plan one', 1)] },
    { path: 'y.md', mentions: [said('Plan two')] },
  ],
  hasMore: true,
}

it('makes a link of the one sentence asked for, with Undo', async () => {
  const more = vi.fn()
  render(
    <UnlinkedMentions
      path="Plan.md"
      next={undefined}
      found={found}
      onMore={more}
    />
  )
  expect(commands.linkMention).not.toHaveBeenCalled()
  const buttons = screen.getAllByRole('button', { name: /^Link this mention/ })
  expect(buttons).toHaveLength(3)
  fireEvent.click(buttons[1] as HTMLElement)
  await waitFor(() => expect(toast).toHaveBeenCalled())
  expect(vi.mocked(commands.linkMention).mock.calls).toEqual([
    ['a/x.md', place('Plan one', 1), 'Plan.md'],
  ])
  expect(lastToast().text).toBe('Linked in x')
  lastToast().how.action.onClick()
  await waitFor(() =>
    expect(commands.unlinkMention).toHaveBeenCalledWith(linked)
  )
  fireEvent.click(screen.getByText('Show more'))
  expect(more).toHaveBeenCalled()
})

it('says when the sentence has changed', async () => {
  vi.mocked(commands.linkMention).mockResolvedValue({
    status: 'error',
    error: {
      type: 'Refused',
      key: 'error.links.mentionChanged',
      values: {},
    } as never,
  })
  render(
    <UnlinkedMentions
      path="Plan.md"
      next={undefined}
      found={found}
      onMore={() => undefined}
    />
  )
  fireEvent.click(screen.getAllByText('Link')[0] as HTMLElement)
  await waitFor(() => expect(toast.error).toHaveBeenCalled())
  expect(toast).not.toHaveBeenCalled()
})

it('leaves the keys on the next sentence', async () => {
  function Page() {
    const [now, setNow] = useState(found)
    vi.mocked(commands.linkMention).mockImplementation(() => {
      setTimeout(() => setNow({ ...found, notes: found.notes.slice(1) }), 20)
      return Promise.resolve(ok(linked))
    })
    return (
      <UnlinkedMentions
        path="Plan.md"
        next={undefined}
        found={now}
        onMore={() => undefined}
      />
    )
  }
  render(<Page />)
  const first = screen.getAllByText('Link')[0] as HTMLElement
  first.focus()
  fireEvent.click(first)
  await waitFor(() => expect(screen.getAllByText('Link')).toHaveLength(1))
  await waitFor(() => expect(screen.getByText('Link')).toHaveFocus())
})

// ---------------------------------------------------------------------------
// The words of a heading were changed

const change = (from: string, to: string): HeadingChange => ({
  before: [{ level: 1, words: from }],
  after: [{ level: 1, words: to }],
  now: [0],
})

it('offers to update the links, and does it only when asked to', async () => {
  await headingChanged('Plan.md', change('Loss', 'Losses'))
  expect(lastToast().text).toBe('3 links lead to this section by its old name.')
  expect(lastToast().how.action.label).toBe('Update them')
  expect(commands.updateHeadingLinks).not.toHaveBeenCalled()
  lastToast().how.action.onClick()
  await waitFor(() => expect(lastToast().text).toBe('3 links updated'))
})

it('takes two changes of one heading for one', async () => {
  await headingChanged('Plan.md', change('A', 'A b'))
  const { id } = lastToast().how
  await headingChanged('Plan.md', change('A b', 'A b c'))
  expect(lastToast().how.id).toBe(id)
  expect(vi.mocked(commands.countHeadingLinks).mock.lastCall).toEqual([
    'Plan.md',
    change('A', 'A b c'),
  ])
  // Back to what it was: nothing is left to offer.
  vi.mocked(commands.countHeadingLinks).mockResolvedValue(
    ok({ links: 0, headings: 1 })
  )
  await headingChanged('Plan.md', change('A b c', 'A'))
  expect(toast.dismiss).toHaveBeenCalledWith(id)
})

it('says it anew when the message went while the links were counted', async () => {
  await headingChanged('Plan.md', change('A', 'A b'))
  const { id, onAutoClose } = lastToast().how
  const again = headingChanged('Plan.md', change('A b', 'A b c'))
  onAutoClose?.()
  await again
  expect(lastToast().how.id).not.toBe(id)
  expect(vi.mocked(commands.countHeadingLinks).mock.lastCall?.[1]).toEqual(
    change('A', 'A b c')
  )
})

it('has one message for all headings of a note', async () => {
  const two = (a: string, b: string) => [
    { level: 1, words: a },
    { level: 2, words: b },
  ]
  vi.mocked(commands.countHeadingLinks).mockResolvedValue(
    ok({ links: 5, headings: 2 })
  )
  const [old, first] = [two('A', 'B'), two('A', 'B b')]
  await headingChanged('Hub.md', { before: old, after: first, now: [0, 1] })
  const { id } = lastToast().how
  const last = [...two('A a', 'B b'), { level: 1, words: 'New' }]
  await headingChanged('Hub.md', { before: first, after: last, now: [0, 1] })
  expect(lastToast().how.id).toBe(id)
  expect(lastToast().text).toBe(
    '5 links lead to 2 sections by their old names.'
  )
  lastToast().how.action.onClick()
  await waitFor(() =>
    expect(commands.updateHeadingLinks).toHaveBeenCalledWith('Hub.md', {
      before: old,
      after: last,
      now: [0, 1],
    })
  )
  expect(commands.updateHeadingLinks).toHaveBeenCalledTimes(1)
})

it('takes the message away when all is taken back', async () => {
  await headingChanged('Plan.md', change('A', 'B'))
  const { id, action } = lastToast().how
  vi.mocked(commands.countHeadingLinks).mockClear()
  await headingChanged('Plan.md', change('B', 'A'))
  expect(toast.dismiss).toHaveBeenCalledWith(id)
  expect(commands.countHeadingLinks).not.toHaveBeenCalled()
  action.onClick() // pressed while it goes
  expect(commands.updateHeadingLinks).not.toHaveBeenCalled()
})

it('does not lose the first words when the second comes while counting', async () => {
  const first = headingChanged('Plan.md', change('A', 'B'))
  const second = headingChanged('Plan.md', change('B', 'C'))
  await Promise.all([first, second])
  expect(toast).toHaveBeenCalledTimes(1)
  lastToast().how.action.onClick()
  await waitFor(() =>
    expect(commands.updateHeadingLinks).toHaveBeenCalledWith(
      'Plan.md',
      change('A', 'C')
    )
  )
})

it('says nothing when no link led there', async () => {
  vi.mocked(commands.countHeadingLinks).mockResolvedValue(
    ok({ links: 0, headings: 1 })
  )
  await headingChanged('Plan.md', change('Loss', 'Losses'))
  expect(toast).not.toHaveBeenCalled()
  expect(await countHeadingLinks('Plan.md', change('a', 'b'))).toEqual({
    links: 0,
    headings: 1,
  })
  expect(await updateHeadingLinks('Plan.md', change('a', 'b'))).toBeTruthy()
})

it('knows the heading a link leads to', () => {
  expect(headingOf('Plan')).toBe('')
  expect(headingOf('Plan#Loss')).toBe('Loss')
  expect(headingOf('#A#B')).toBe('A#B')
  expect(headingOf('a.md#The%20loss')).toBe('The loss')
  expect(headingOf('Plan#50% more')).toBe('50% more')
  expect(headingOf('Plan#^a1b2')).toBe('')
})
