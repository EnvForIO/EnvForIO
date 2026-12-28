import { expect, it } from 'vitest'
import en from '../../locales/en.json'
import { ROW_KEYS } from '@/pages/tasks/useRowKeys'
import { SHORTCUTS } from './shortcuts'

it('lists every key of a task row', () => {
  const tasks = SHORTCUTS.find(group => group.titleKey === 'tasks.view.Tasks')
  const listed = tasks?.rows.flatMap(row => row.keys) ?? []
  for (const key of ROW_KEYS.split(' '))
    expect(listed).toContain(key.replace('Control', 'CmdOrCtrl'))
})

it('names every key', () => {
  for (const { titleKey, rows } of SHORTCUTS)
    for (const key of [titleKey, ...rows.map(row => row.labelKey)])
      expect(en).toHaveProperty([key])
})
