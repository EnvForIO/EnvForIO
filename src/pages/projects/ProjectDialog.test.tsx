/** A paper that joins the project of a conference: whose deadline holds. */
import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { render, screen } from '@/test/test-utils'
import type { Picked } from './ConferencePicker'
import { ProjectDialog } from './ProjectDialog'

const ok = (data: unknown) => vi.fn().mockResolvedValue({ status: 'ok', data })
const project = { id: 8, name: 'ICML 2027', color: '#346db2' }

/** The second round of a conference that has a project. */
const picked = {
  conference: { key: 'icml', title: 'ICML' },
  round: {
    edition: { id: 'icml27', year: 2027, projectId: 8 },
    stage: { comment: '' },
    stageIndex: 1,
    at: new Date(2027, 1, 1, 12).getTime(),
  },
} as unknown as Picked

function show(deadline: string) {
  Object.assign(commands, { listProjects: ok([{ ...project, deadline }]) })
  render(
    <ProjectDialog
      open
      onOpenChange={() => undefined}
      fromIdea={{ picked, ideaId: 5 }}
    />
  )
}

beforeEach(() => {
  Object.assign(commands, {
    getToday: () => Promise.resolve('2026-12-28'),
    listProjectTemplates: () => Promise.resolve([]),
    listConferences: ok({ fetchedAt: null, conferences: [] }),
  })
})

it('says that a round that is over gives way to the one picked', async () => {
  show('2026-12-01')
  expect(
    await screen.findByText(
      /Its deadline, Dec 1, has gone by: it becomes Feb 1/
    )
  ).toBeVisible()
})

it('leaves a deadline that is still to come', async () => {
  show('2027-01-10')
  await screen.findByText(/ICML 2027 has a project/)
  await new Promise(done => setTimeout(done, 30))
  expect(screen.queryByText(/it becomes/)).toBeNull()
})
