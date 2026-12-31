import { describe, expect, it } from 'vitest'
import {
  defined,
  definitionsEnd,
  noMacros,
  takeDefinitions,
  type Macros,
} from './macros'
import { macrosAt } from './numbers'
import { renderMath } from './render'
import { openNote } from '../test-editor'

const from = (text: string): Macros =>
  defined(noMacros, takeDefinitions(text).definitions)

/** What a reader sees of a formula. */
function seen(tex: string, macros: Macros): string {
  const box = document.createElement('div')
  const { html, error } = renderMath(tex, true, macros)
  box.innerHTML = html
  return error ?? box.querySelector('.katex-html')?.textContent ?? ''
}

it.each([
  ['\\newcommand{\\a}{x}', '\\a y', 'xy'],
  ['\\newcommand\\a[2]{#2#1}', '\\a{x}{y}', 'yx'],
  ['\\newcommand{\\a}[2]{#1}', '\\a{x}{y}z', 'xz'], // one is not used
  ['\\newcommand{\\a}[2][q]{#1#2}', '\\a{y}', 'qy'],
  ['\\newcommand{\\a}[2][q]{#1#2}', '\\a[x]{y}', 'xy'],
  ['\\def\\a#1{(#1)}', '\\a{x}', '(x)'],
  ['\\DeclareMathOperator{\\a}{rank}', '\\a x', 'rankx'],
  ['\\newcommand{\\a}{x}\\renewcommand{\\a}{y}', '\\a', 'y'],
  ['\\newcommand{\\a}{x}\\newcommand{\\a}{y}', '\\a', 'y'],
  ['\\newcommand{\\a}{x}\\providecommand{\\a}{y}', '\\a', 'x'],
  ['\\newcommand{\\a}{\\b}\\newcommand{\\b}{x} % \\def\\b{z}', '\\a', 'x'],
  ['\\newcommand{\\a}{ % \\}\n x }', '\\a', 'x'],
])('%s', (definitions, tex, result) => {
  const macros = from(definitions)
  expect(seen(tex, macros).replace(/[\s\u200b\u2061]/g, '')).toBe(result)
})

it('ends where nothing is defined, and goes on over lines', () => {
  expect(definitionsEnd('\\newcommand{\\a}{b} text')).toBe(18)
  expect(definitionsEnd('\\newcommand{\\a}{b')).toBe(-1)
  expect(definitionsEnd('\\newcommand is')).toBe(0)
  expect(definitionsEnd('\\def\\a#2{b}')).toBe(0)
})

describe('a note of somebody else', () => {
  it.each([
    ['itself', '\\def\\a{x\\a}', '\\a'],
    ['two of them', '\\def\\a{\\b}\\def\\b{\\a}', '\\a'],
    [
      'doubling',
      `\\def\\a{${'x'.repeat(1900)}}` +
        'bcdefghijklmnop'
          .split('')
          .map(
            (c, i) =>
              `\\def\\${c}{\\${'abcdefghijklmno'[i] ?? 'a'}\\${'abcdefghijklmno'[i] ?? 'a'}}`
          )
          .join(''),
      '\\p',
    ],
    [
      'arguments',
      '\\def\\d#1{#1#1}',
      `${'\\d{'.repeat(30)}${'x'.repeat(100)}${'}'.repeat(30)}`,
    ],
  ])('cannot stop the app with %s', (_, definitions, tex) => {
    const start = performance.now()
    expect(renderMath(tex, true, from(definitions)).error).toMatch(
      /Too many|too long/
    )
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('cannot bring its own HTML or an address', () => {
    const macros = from(
      '\\def\\a{\\href{javascript:alert(1)}{x}}\\def\\b{\\htmlClass{y}{x}}\\def\\c{\\includegraphics{https://a.b/c.png}}'
    )
    for (const tex of ['\\a', '\\b', '\\c']) {
      const { html } = renderMath(tex, true, macros)
      expect(html).not.toMatch(/ href=|javascript|class="y|<img/)
    }
  })
})

it('holds from where it stands, also when it is in a formula', () => {
  const text =
    '$\\a$ and $\\def\\a{1}\\a$ and $\\a$\n\n\\renewcommand{\\a}{2}\n\n$\\a$\n\n`\\def\\a{3}` $\\a$'
  const { state } = openNote(text).view
  const at = (n: number) => {
    let place = -1
    for (let i = 0; i <= n; i++) place = text.indexOf('$\\a$', place + 1)
    return macrosAt(state, place).get('\\a')?.body
  }
  expect([at(0), at(1), at(2), at(3)]).toEqual([undefined, '1', '2', '2'])
})

it('refers to an equation out of a command', () => {
  const { view } = openNote(
    '|\n\n\\newcommand{\\by}[1]{\\text{by \\eqref{#1}}}\n\n\\begin{equation} a \\by{b} \\end{equation}\n\n\\begin{equation} b \\label{b} \\end{equation}'
  )
  const first = view.dom.querySelector('.katex-html')
  expect(first?.textContent.replace(/\s/g, '')).toContain('by(2)')
})

it('gives up on a definition that never ends', () => {
  const lines = Array.from({ length: 10_000 }, (_, i) => `a_${i} } {`)
  const start = performance.now()
  openNote(`|\n\n\\newcommand{\\a}{\n${lines.join('\n')}`)
  expect(performance.now() - start).toBeLessThan(3000)
})

it('sets the words between the formulas of subequations', () => {
  const words = (tex: string) => {
    const { view } = openNote(
      `|\n\n\\begin{subequations}\n${tex}\n\\begin{equation} a \\end{equation}\n\\end{subequations}`
    )
    return view.dom.querySelector('.note-formula-words')
  }
  const box = words(
    "where \\emph{all of \\textbf{these}} --- see~\\texttt{a\\_b}, ``so'' <b> \\& \\emph{a $x_1$ b}"
  )
  expect(box?.querySelector('em strong')?.textContent).toBe('these')
  expect(box?.querySelector('code')?.textContent).toBe('a_b')
  expect(box?.querySelector('b')).toBeNull()
  expect(box?.querySelectorAll('em')[1]?.querySelector('.katex')).not.toBeNull()
  expect(box?.textContent).toMatch(
    /^where all of these — see\u00a0a_b, “so” <b> & a/
  )
  expect(words('see \\cite{x}')).toBeNull() // shown as its source
})
