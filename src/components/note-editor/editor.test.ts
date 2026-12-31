/** The editor as a whole: what the text is after typing. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openNote } from './test-editor'

afterEach(() => document.body.replaceChildren())

describe('formulas', () => {
  it('types a formula without a closing dollar or a brace', () => {
    const note = openNote('|')
    note.type('so $x')
    expect(note.read()).toBe('so $x|$')
    note.type('_i')
    note.type(' = 1//;aq')
    expect(note.read()).toBe('so $x_i = \\frac{1}{\\alpha q|}$')
    note.press('Tab')
    note.press('Tab')
    note.type('.')
    expect(note.read()).toBe('so $x_i = \\frac{1}{\\alpha q}$.|')
  })

  it('walks through nested places in both directions', () => {
    const note = openNote('|')
    note.type('$//sqrtx')
    expect(note.read()).toBe('$\\frac{\\sqrt{x|}}{}$')
    note.press('Tab')
    note.type('y')
    note.press('Tab')
    note.type('2')
    expect(note.read()).toBe('$\\frac{\\sqrt{x}y}{2|}$')
    note.press('Tab', true)
    expect(note.read()).toBe('$\\frac{\\sqrt{x}y|}{2}$')
    note.press('Tab', true)
    expect(note.read()).toBe('$\\frac{\\sqrt{x|}y}{2}$')
  })

  it('goes on with shortcuts after a script and a space', () => {
    const note = openNote('|')
    note.type('$w_i = 1 - //')
    expect(note.read()).toBe('$w_i = 1 - \\frac{|}{}$')
    note.type('{2}{;b}')
    expect(note.read()).toBe('$w_i = 1 - \\frac{2}{\\beta}|$')
    note.type(' + sum')
    note.press('Tab')
    note.type('N')
    note.press('Tab')
    note.type('x_ij')
    expect(note.read()).toBe(
      '$w_i = 1 - \\frac{2}{\\beta} + \\sum_{}^{N} x_{ij}|$'
    )
  })

  it('undoes a shortcut in one step', () => {
    const note = openNote('$y|$')
    note.type(' + x//')
    expect(note.read()).toBe('$y + \\frac{x}{|}$')
    note.undo()
    expect(note.read()).toBe('$y + x//|$')
  })

  it('leaves text and code alone', () => {
    const text = openNote('|')
    text.type('a sum // ;a x_1 (b [c {d')
    expect(text.read()).toBe('a sum // ;a x_1 (b [c {d|')
    const code = openNote('`|`')
    code.type('$x_1//')
    expect(code.read()).toBe('`$x_1//|`')
    const block = openNote('```\n|\n```')
    block.type('$$ $x (sum')
    expect(block.read()).toBe('```\n$$ $x (sum|\n```')
  })

  it('opens a formula with its own lines, and leaves it', () => {
    const note = openNote('|')
    note.type('$$')
    expect(note.read()).toBe('$$\n|\n$$')
    note.type('ali')
    note.type('x')
    note.press('Tab')
    note.type('1')
    note.press('Enter')
    expect(note.read()).toBe(
      '$$\n\\begin{aligned}\nx &= 1 \\\\\n| &= \n\\end{aligned}\n$$'
    )
    note.press('Enter')
    note.press('Tab')
    expect(note.read()).toBe(
      '$$\n\\begin{aligned}\nx &= 1\n\\end{aligned}\n$$\n|'
    )
  })

  it('keeps the signs of a quote with Enter', () => {
    const note = openNote('> |')
    note.type('$$')
    note.type('cases')
    note.type('a')
    note.press('Tab')
    note.type('b')
    note.press('Enter')
    expect(note.read()).toBe(
      '> $$\n> \\begin{cases}\n> a & b \\\\\n> | & \n> \\end{cases}\n> $$'
    )
    note.press('Enter')
    expect(note.read()).toBe(
      '> $$\n> \\begin{cases}\n> a & b\n> \\end{cases}|\n> $$'
    )
  })

  it('adds no end that is there, and none in code', () => {
    const other = openNote('|\na\n\\end{align}')
    other.type('\\begin{align}')
    expect(other.read()).toBe('\\begin{align}|\na\n\\end{align}')
    const code = openNote('```\n|\n```')
    code.type('\\begin{align}')
    expect(code.read()).toBe('```\n\\begin{align}|\n```')
  })

  it('leaves words and comments in a formula alone', () => {
    for (const text of [
      '\\begin{align}\na % sum of alpha -> int\n\\end{align}',
      '\\begin{align}\n\\intertext{for all sum, int}\n\\end{align}',
      '\\begin{subequations}\nthe sum of (all) int -> x_ij\n\\end{subequations}',
    ]) {
      const note = openNote('|')
      const [first = '', ...rest] = text.split('\n')
      note.type(first)
      for (const line of rest) {
        note.press('Enter')
        note.type(line)
      }
      expect(note.read()).toBe(`${text}|`)
    }
  })

  it('matches brackets, steps over them and deletes pairs', () => {
    const note = openNote('$a|$')
    note.type('(b)')
    expect(note.read()).toBe('$a(b)|$')
    note.type('{')
    note.press('Backspace')
    expect(note.read()).toBe('$a(b)|$')
    note.type('\\{')
    expect(note.read()).toBe('$a(b)\\{|\\}$')
    note.type('x\\}')
    expect(note.read()).toBe('$a(b)\\{x\\}|$')
  })
})

describe('the text', () => {
  it('is what was opened until something is typed, line ends included', () => {
    const onChange = vi.fn()
    const note = openNote('# a\r\n\r\n* b\r\n', { onChange })
    expect(onChange).not.toHaveBeenCalled()
    note.view.dispatch({ changes: { from: 0, insert: 'x' } })
    expect(onChange).toHaveBeenLastCalledWith('x# a\r\n\r\n* b\r\n')
  })

  it('moves a list item with its children by its marker', () => {
    const note = openNote('10. a\n11. b|\n    - c')
    note.press('Tab')
    expect(note.read()).toBe('10. a\n    11. b|\n        - c')
    note.press('Tab', true)
    expect(note.read()).toBe('10. a\n11. b|\n    - c')
  })

  it('continues a list of tasks', () => {
    const note = openNote('- [x] a|')
    note.press('Enter')
    expect(note.read()).toBe('- [x] a\n- [ ] |')
    note.press('Enter')
    expect(note.read()).toBe('- [x] a\n\n|')
  })
})

describe('pictures from the web', () => {
  const pictures = () =>
    [...document.querySelectorAll<HTMLImageElement>('.note-image img')].map(
      image => image.src
    )

  it('are not loaded before they are asked for', () => {
    openNote(
      '|\n\n![d](assets/d.png)\n\n![a](https://a.org/1.png)\n\n![b](HTTP://b.org/2.png)'
    )
    expect(pictures()).toEqual([expect.stringContaining('assets/d.png')])
    expect(document.body.textContent).toContain('Image from a.org')
  })

  it('load by host, and only in that note', async () => {
    const text =
      '|\n\n![a](https://a.org/1.png)\n\n![c](https://a.org/3.png)\n\n![b](https://b.org/2.png)'
    openNote(text)
    document.querySelector<HTMLElement>('.note-image-remote button')?.click()
    await Promise.resolve()
    expect(pictures()).toEqual(['https://a.org/1.png', 'https://a.org/3.png'])
    document.body.replaceChildren()
    openNote(text)
    expect(pictures()).toEqual([])
  })
})

it('follows a link in a drawn table', () => {
  const openLink = vi.fn()
  openNote('text|\n\n a | b \n---|---\n [[Method]] | c ', { openLink })
  const link = document.querySelector('.note-cells .note-link')
  for (const type of ['mousedown', 'click'])
    link?.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }))
  expect(openLink).toHaveBeenCalledWith(
    'Method',
    expect.objectContaining({ inPlace: false })
  )
})
