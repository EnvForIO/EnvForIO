import { expect, it } from 'vitest'
import { onceEach } from './same-sentence'

const plain = (text: string) => ({ text, hit: false })
const hit = (text: string) => ({ text, hit: true })

it('shows a sentence with two links once, with both marked', () => {
  expect(
    onceEach([
      [plain('See '), hit('Plan'), plain(' and the loss.')],
      [plain('See Plan and '), hit('the loss'), plain('.')],
      [hit('Plan'), plain(' again')],
    ])
  ).toEqual([
    [plain('See '), hit('Plan'), plain(' and '), hit('the loss'), plain('.')],
    [hit('Plan'), plain(' again')],
  ])
})
