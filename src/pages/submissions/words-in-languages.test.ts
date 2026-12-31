import i18n from '@/i18n/config'
import { afterEach, expect, it } from 'vitest'
import { showLanguage } from '@/i18n/start'
import { calledOf } from './dates'

afterEach(() => showLanguage('en'))

it('knows what is due by its kind, not by the English word', async () => {
  const of = (name: string) =>
    calledOf({ kind: name ? 'Other' : 'Reply', name }, 'Conference', i18n.t)
  expect(of('')).toEqual({
    name: 'Rebuttal due',
    bare: 'Rebuttal',
    saysDue: true,
  })
  expect(of('Slides due')).toMatchObject({ bare: 'Slides', saysDue: true })
  for (const name of [
    '版权表截止',
    '版权表 截止日期',
    '版权表到期',
    '版权表〆切',
  ])
    expect(of(name)).toMatchObject({ bare: '版权表', saysDue: true })
  expect(of('版权表')).toMatchObject({ bare: '版权表', saysDue: false })
  await showLanguage('en-XA') // no " due" at its end
  expect(of('').saysDue).toBe(true)
  expect(of('').name).not.toBe(of('').bare)
})
