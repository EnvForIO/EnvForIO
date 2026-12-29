import { expect, it } from 'vitest'
import { findSubmissions } from './palette'
import { ownDate, submission } from './test-submission'

const all = [
  submission({ id: 1, counts: false }),
  submission({ id: 2 }),
  submission({
    id: 3,
    title: 'Haptic skin',
    venue: 'IEEE Trans. Haptics',
    publisher: 'IEEE',
    number: 'TH-26-0193',
    decision: 'Major revision',
    dates: [ownDate({ submissionId: 3 })],
  }),
]

it.each([
  ['aamas', [2, 1]], // the one that counts first
  ['th-26', [3]],
  ['openreview budgets', [2, 1]],
  ['skin ieee', [3]],
  ['copyright', [3]],
  ['haptic major', [3]],
  ['nothing', []],
])('%s', (search, ids) => {
  expect(findSubmissions(all, search).map(({ thing }) => thing.id)).toEqual(ids)
})
