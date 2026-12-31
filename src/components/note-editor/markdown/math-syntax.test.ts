import { describe, expect, it } from 'vitest'
import { noteLanguage } from './language'

/** The text of every node with this name. */
function nodes(text: string, name: string): string[] {
  const found: string[] = []
  noteLanguage.language.parser.parse(text).iterate({
    enter: node => {
      if (node.name === name) found.push(text.slice(node.from, node.to))
    },
  })
  return found
}

describe('formulas', () => {
  it.each([
    ['so $x_1 * y_1 * z$ holds', ['$x_1 * y_1 * z$']],
    ['$a$ and $b$', ['$a$', '$b$']],
    ['inline $$x$$ too', ['$$x$$']],
    ['costs $5 and $6', []],
    ['$5 or $x$ or $\\pi$', ['$x$', '$\\pi$']],
    ['so $a + $.', ['$a + $']], // still being typed
    ['`$x$` and \\$x$', []],
    ['$a\nb$', []],
    ['$a \\$ now', ['$a \\$']], // about to type a command
    ['$a \\$ b$', ['$a \\$ b$']],
    ['so \\(x_1 * y * z\\) holds', ['\\(x_1 * y * z\\)']],
    ['so \\[ \\pi = y \\] and a\\[1\\], \\[note\\]', ['\\[ \\pi = y \\]']],
    ['a \\(see below\\) \\\\(b\\)', []],
  ])('finds the inline ones in %s', (text, result) => {
    expect(nodes(text, 'InlineMath')).toEqual(result)
    expect(nodes(text, 'Emphasis')).toEqual([])
  })

  it('finds blocks, with blank lines, in lists and right under text', () => {
    expect(nodes('$$\na\n\nb\n$$\nend', 'BlockMath')).toEqual([
      '$$\na\n\nb\n$$',
    ])
    expect(nodes('text\n$$ x $$\nend', 'BlockMath')).toEqual(['$$ x $$'])
    expect(nodes('- a\n  $$\n  b\n  $$\n- c', 'ListItem')).toHaveLength(2)
    expect(nodes('> $$\n> x\n> $$\n\nend', 'BlockMath')).toEqual([
      '$$\n> x\n> $$',
    ])
  })

  it('leaves code below a \\begin without its \\end alone', () => {
    const text = '\\begin{align}\n```py\na\n```\nb'
    expect(nodes(text, 'OpenMath')).toEqual(['\\begin{align}'])
    expect(nodes(text, 'FencedCode')).toEqual(['```py\na\n```'])
  })

  it('keeps code and quotes around a block apart', () => {
    expect(nodes('```\n$$\nx\n$$\n```', 'BlockMath')).toEqual([])
    expect(nodes('> $$\n> x\n\n# end', 'ATXHeading1')).toEqual(['# end'])
  })
})

it('finds [[links]]', () => {
  expect(nodes('see [[a b]] and [[c|d]]', 'WikiLink')).toEqual([
    '[[a b]]',
    '[[c|d]]',
  ])
  expect(nodes('[[]] `[[a]]` $[[a]]$', 'WikiLink')).toEqual([])
})
