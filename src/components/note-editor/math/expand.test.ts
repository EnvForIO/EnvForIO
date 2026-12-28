import { describe, expect, it } from 'vitest'
import { expand } from './expand'

/** The formula after the shortcut, or null when nothing fires. */
function after(before: string): string | null {
  const found = expand(before)
  return found && before.slice(0, before.length - found.eat) + found.insert
}

describe('expand', () => {
  it.each([
    [';a', '\\alpha'],
    ['x + ;G', 'x + \\Gamma'],
    ['a <=', 'a \\le'],
    ['x \\in ;R', 'x \\in \\mathbb{R}'],
    ['a xx ', 'a \\times '],
    ['a !=', 'a \\ne'],
    ['\\sum_{i inn', '\\sum_{i \\in'],
    ['x_//', 'x_{\\frac{□}{□}}□'],
    ['2sin', '2\\sin'],
    ['oo', '\\infty'],
  ])('%s becomes %s', (before, result) => {
    expect(after(before)).toBe(result)
  })

  it.each([
    ['//', '\\frac{□}{□}□'],
    ['1 + 2x//', '1 + \\frac{2x}{□}□'],
    ['(a+b)//', '\\frac{a+b}{□}□'],
    ['(a+b)c//', '\\frac{(a+b)c}{□}□'],
    ['a = x_{i}^{2}//', 'a = \\frac{x_{i}^{2}}{□}□'],
    ['\\alpha x//', '\\frac{\\alpha x}{□}□'],
    ['\\frac{a}{b}//', '\\frac{\\frac{a}{b}}{□}□'],
    ['a \\cdot b//', 'a \\cdot \\frac{b}{□}□'],
    ['a \\\\b//', 'a \\\\\\frac{b}{□}□'],
  ])('takes the term before %s', (before, result) => {
    expect(after(before)).toBe(result)
  })

  it.each([
    ['xsr', 'x^{2}'],
    ['(a+b)sr', '(a+b)^{2}'],
    ['\\alpha sr', '\\alpha^{2}'],
    ['\\alphasr', '\\alpha^{2}'],
    ['ab + xhat', 'ab + \\hat{x}'],
    ['\\theta hat', '\\hat{\\theta}'],
    ['x_{i}hat', '\\hat{x_{i}}'],
  ])('%s becomes %s', (before, result) => {
    expect(after(before)).toBe(result)
  })

  it.each([
    'point', // a word that ends like a shortcut
    '\\sum',
    '\\int',
    '\\widehat',
    '\\sqrt',
    '\\_',
    'f(x;a', // a separator, as in I(X;Y)
    't_{max',
    'f^{**',
    'n!=',
    'xx^',
    'pd',
    '\\text{the sum',
    '\\begin{cases',
    '\\mathrm{sum',
    'sr', // nothing to square
    'a',
  ])('leaves %s alone', before => {
    expect(after(before)).toBeNull()
  })
})
