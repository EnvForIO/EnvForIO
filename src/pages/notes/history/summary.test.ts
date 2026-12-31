import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { summaryText } from './summary'

const nothing = {
  wordsAdded: 0,
  wordsRemoved: 0,
  cells: 0,
  rows: 0,
  columnsAdded: 0,
  columnsRemoved: 0,
  tablesAdded: 0,
  tablesRemoved: 0,
  formulas: 0,
  code: 0,
}

it('says what changed in a line', () => {
  const say = (some: Partial<typeof nothing>) =>
    summaryText({ ...nothing, ...some }, i18n.t)
  expect(say({ wordsAdded: 1 })).toBe('1 word added')
  expect(say({ wordsAdded: 12, wordsRemoved: 3, cells: 2 })).toBe(
    '12 words added, 3 words taken out, 2 table cells changed'
  )
  expect(say({ tablesRemoved: 1 })).toBe('1 table taken out')
  expect(say({})).toBe('Only punctuation, formatting or spaces changed')
})
