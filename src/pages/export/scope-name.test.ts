import { expect, it } from 'vitest'
import type { ExportScope } from '@/lib/tauri-bindings'
import { scopeName } from './scope-name'

it.each<[ExportScope, string]>([
  [{ kind: 'Project', id: 1 }, 'Thesis'],
  [{ kind: 'Day', date: '2026-12-29' }, 'Tomorrow'],
  [{ kind: 'Week', date: '2026-12-30' }, 'Dec 28 to Jan 3'],
  [{ kind: 'Month', date: '2026-12-30' }, 'December 2026'],
  [{ kind: 'Range', from: '2026-12-28', to: '2027-01-31' }, 'Dec 28 to Jan 31'],
])('%j', (scope, name) => {
  expect(scopeName(scope, 'Thesis', '2026-12-28')).toBe(name)
})
