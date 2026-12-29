import { expect, it } from 'vitest'
import { offerFor } from './idea'
import { currentOf } from './turn'
import { ownDate, submission } from './test-submission'

const accepted = submission({ outcome: 'Accepted', stage: 'Decided' })
const rejected = submission({
  id: 2,
  outcome: 'Rejected',
  counts: false,
  needs: 'ChooseNext',
})

it('offers Done once the final version is sent, and Writing after a no', () => {
  expect(offerFor('Submitted', [accepted])?.status).toBe('Done')
  expect(
    offerFor('Submitted', [{ ...accepted, needs: 'SendFinal' }])
  ).toBeNull()
  const withForm = { ...accepted, dates: [ownDate()] }
  expect(offerFor('Submitted', [withForm])).toBeNull()
  expect(offerFor('Done', [accepted])).toBeNull()
  expect(offerFor('Submitted', [rejected])?.status).toBe('Writing')
  expect(offerFor('Writing', [rejected])).toBeNull()
  expect(offerFor('Submitted', [])).toBeNull()
})

it('offers Submitted once a paper is out', () => {
  const out = submission()
  expect(offerFor('Spark', [out])?.status).toBe('Submitted')
  expect(offerFor('Submitted', [out])).toBeNull()
  expect(offerFor('Dropped', [out])).toBeNull()
  // It is being written again.
  expect(offerFor('Writing', [{ ...out, needs: 'Revise' }])).toBeNull()
})

it('offers nothing while another paper of the idea is out', () => {
  const out = submission({ id: 3 })
  const all = [rejected, accepted, out]
  expect(
    offerFor(
      'Submitted',
      currentOf(all, () => true)
    )
  ).toBeNull()
})

it('has the one that counts first, without those sent on', () => {
  const next = { id: 3, venue: 'ICLR 2027', outcome: null }
  const all = [{ ...rejected, next }, { ...rejected, id: 4 }, submission()]
  expect(currentOf(all, () => true).map(s => s.id)).toEqual([1, 4])
})
