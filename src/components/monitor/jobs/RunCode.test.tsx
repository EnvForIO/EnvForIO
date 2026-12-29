import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { copyText } from '@/lib/copy'
import type { JobRecord } from '@/lib/tauri-bindings'
import { render, screen } from '@/test/test-utils'
import { RunCode } from './RunCode'
import type { CodeOf } from './run-code'
import { RunHead } from './RunHead'

vi.mock('@/lib/copy', () => ({
  COPIED_FOR: 2000,
  copyText: vi.fn().mockResolvedValue(true),
}))

const COMMIT = '9f3c2ab41d0e7c5582aa0b1c2d3e4f5061728394'
const run: CodeOf = {
  startedAt: 0,
  commitBefore: '41d0e7c5582aa0b1c2d3e4f50617283949f3c2ab',
  code: {
    folder: '/home/me/seg',
    commit: COMMIT,
    branch: 'main',
    changed: 0,
    readAt: 7_200_000,
  },
}

it('keeps the rest folded, and copies the whole commit', async () => {
  const user = userEvent.setup()
  render(<RunCode run={run} />)
  expect(screen.queryByText(COMMIT)).toBeNull()
  await user.click(screen.getByRole('button', { name: /^9f3c2ab on main/ }))
  expect(screen.getByText('/home/me/seg')).toBeInTheDocument()
  expect(screen.getByText('Commit 41d0e7c')).toBeInTheDocument()
  expect(screen.getByText(/read this 2h 00m after/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Copy commit' }))
  expect(copyText).toHaveBeenCalledWith(COMMIT)
})

it('says nothing at all without Git', () => {
  const { container } = render(<RunCode run={{ ...run, code: null }} />)
  expect(container.querySelector('button, dl')).toBeNull()
})

it('unfolds in the line of a run without opening its machine', async () => {
  const user = userEvent.setup()
  const onOpen = vi.fn()
  const head = (code: JobRecord['code']) => (
    <RunHead
      title="seed 3"
      place="lab, GPU 0"
      run={{ ...run, code }}
      aim=""
      ask=""
      onOpen={onOpen}
      long={null}
      last=""
    />
  )
  const { rerender } = render(head(run.code))
  await user.click(screen.getByRole('button', { name: /^9f3c2ab/ }))
  expect(screen.getByText(COMMIT)).toBeInTheDocument()
  expect(onOpen).not.toHaveBeenCalled()
  rerender(head(null))
  expect(screen.queryByText(COMMIT)).toBeNull()
})
