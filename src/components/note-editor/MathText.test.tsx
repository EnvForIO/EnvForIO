import { expect, it } from 'vitest'
import { render } from '@/test/test-utils'
import MathText from './MathText'

const shown = (text: string) => render(<MathText text={text} />).container

it('sets the formulas of a line, and leaves prices and slips alone', () => {
  expect(shown('as $\\tau$ is').querySelectorAll('.katex')).toHaveLength(1)
  expect(shown('as $\\tau$ is').textContent).toMatch(/^as .*τ.* is$/)
  expect(shown('from $5 to $6 each').textContent).toBe('from $5 to $6 each')
  expect(shown('cut off at $\\ta').textContent).toBe('cut off at $\\ta')
})
