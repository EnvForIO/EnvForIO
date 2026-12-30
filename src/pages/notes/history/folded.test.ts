import { expect, it } from 'vitest'
import type { LineRow } from '@/lib/tauri-bindings'
import { folded } from './folded'

const rows = (signs: string): LineRow[] =>
  [...signs].map((sign, i) => ({
    how: sign === '+' ? 'Added' : sign === '-' ? 'Removed' : 'Same',
    pieces: [{ how: 'Same', text: `${i}` }],
  }))
const shape = (signs: string) =>
  folded(rows(signs)).map(
    ({ type, at, rows }) => `${type} ${at} ${rows.length}`
  )

it('folds what is far from any change', () => {
  expect(shape('    -+    ')).toEqual(['folded 0 3', 'rows 3 4', 'folded 7 3'])
  expect(shape('  + + ')).toEqual(['rows 0 6']) // one line is not folded
  expect(shape('+')).toEqual(['rows 0 1'])
  expect(shape('')).toEqual([])
})
