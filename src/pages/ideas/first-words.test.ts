import { expect, it } from 'vitest'
import { firstWords } from './first-words'

it('gives the words of a note without its marks', () => {
  const note =
    '# Main point\n\n- [x] **Weights** beat `cuts`, see [[paper:x1|FixMatch]]\n- [code](https://a.b) with $w_i$'
  expect(firstWords(note)).toBe('Weights beat cuts, see FixMatch code with w_i')
  expect(firstWords('## Only this')).toBe('Only this')
  expect(firstWords('  \n')).toBe('')
  expect(firstWords('word '.repeat(99)).length).toBeLessThan(170)
})
