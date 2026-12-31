import { expect, it } from 'vitest'
import type { CitedPaper } from '@/lib/tauri-bindings'
import { familyName, listedNames, shortNames, yearLetters } from './names'

const by = (...authors: string[]): CitedPaper => ({
  key: 'a',
  reference: authors.join(),
  title: 'On silence as a signal in teams',
  authors,
  wholeNames: [],
  year: 2025,
  venue: '',
})

it('takes the family name', () => {
  expect(familyName('Maya L. Rivera')).toBe('Rivera')
  expect(familyName('Jan van den Berg')).toBe('van den Berg')
  expect(familyName('晓明 陈')).toBe('陈晓明')
  expect(familyName('陈晓明')).toBe('陈晓明')
  expect(familyName('Plato')).toBe('Plato')
})

it('names one, two and more', () => {
  expect(shortNames(by('Maya Rivera'))).toBe('Rivera')
  expect(shortNames(by('Maya Rivera', 'Bo Li'))).toBe('Rivera and Li')
  expect(shortNames(by('Maya Rivera', 'Bo Li', 'C D'))).toBe('Rivera et al.')
  expect(shortNames(by())).toBe('On silence as a signal…')
})

it('keeps the name of an organisation whole', () => {
  const who = 'World Health Organization'
  const paper = { ...by(who, 'Bo Li'), wholeNames: [who] }
  expect(shortNames(paper)).toBe('World Health Organization and Li')
  expect(listedNames(paper)).toBe('World Health Organization, & Li, B.')
})

it('lists them with their first letters', () => {
  expect(listedNames(by('Maya L. Rivera', 'Jean-Luc Bo', '晓明 陈'))).toBe(
    'Rivera, M. L., Bo, J.-L., & 陈晓明'
  )
  const many = Array.from({ length: 12 }, (_, i) => `A Name${i}`)
  expect(listedNames(by(...many))).toMatch(/Name5, A\., … Name11, A\.$/)
})

it('joins names in Chinese and Japanese characters as papers there do', () => {
  const two = by('晓明 陈', '李华')
  expect(shortNames(two)).toBe('陈晓明和李华')
  expect(listedNames(two)).toBe('陈晓明、李华')
  const three = by('晓明 陈', '李华', '王芳')
  expect(shortNames(three)).toBe('陈晓明等')
  expect(shortNames(three, true)).toBe('陈晓明 等')
  expect(listedNames(three)).toBe('陈晓明、李华、王芳')

  // Kana in the title is enough for Japanese.
  const title = '協調における沈黙'
  expect(shortNames({ ...two, title })).toBe('陈晓明と李华')
  expect(shortNames({ ...three, title }, true)).toBe('陈晓明 ほか')
  expect(shortNames(by('山田 さくら', '鈴木 健'))).toContain('と')

  // Mixed ones stay as in English; only who is shown counts.
  const mixed = by('晓明 陈', 'Wei Zhang')
  expect(shortNames(mixed)).toBe('陈晓明 and Zhang')
  expect(listedNames(mixed)).toBe('陈晓明, & Zhang, W.')
  expect(shortNames(by('晓明 陈', 'Wei Zhang', 'Bo Li'))).toBe('陈晓明等')
  expect(shortNames(by('Wei Zhang', '晓明 陈', '李华'))).toBe('Zhang et al.')

  const many = by(...Array.from({ length: 12 }, () => '李华'))
  expect(listedNames(many)).toBe('李华、李华、李华、李华、李华、李华等')
})

it('tells two of one year apart', () => {
  const letters = yearLetters([
    { ...by('A Li'), reference: 'one' },
    { ...by('B Li'), reference: 'two' },
    { ...by('C Wu'), reference: 'three' },
  ])
  expect([...letters]).toEqual([
    ['one', 'a'],
    ['two', 'b'],
  ])
})
