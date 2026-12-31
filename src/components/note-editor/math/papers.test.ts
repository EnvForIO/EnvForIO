/**
 * Formulas as papers have them (`scripts/latex-notes/papers.md`, which is also
 * compiled with a real LaTeX), broken ones at random, and how long it takes.
 */
import { ensureSyntaxTree } from '@codemirror/language'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import papers from '../../../../scripts/latex-notes/papers.md?raw'
import { equationsOf, equationNumbers } from './numbers'
import { renderDrawn } from './render'
import { openNote } from '../test-editor'

// Keys of papers are told to the database, and there is none.
beforeEach(() => void vi.spyOn(console, 'warn').mockReturnValue(undefined))

function open(text: string) {
  const note = openNote(`|${text}`) // the cursor is at the first bar
  ensureSyntaxTree(note.view.state, text.length, 10_000)
  note.view.dispatch({ selection: { anchor: 0 } })
  return note
}

it('draws all of 60 snippets, each with the numbers LaTeX gives', () => {
  const { view } = open(papers)
  const { drawn } = view.state.field(equationNumbers)
  expect(drawn.size).toBe(60)
  const broken = [...drawn.values()].flatMap(formula => {
    const { error } = renderDrawn(formula)
    return error === null ? [] : [`${error}: ${formula.scan.source}`]
  })
  expect(broken).toEqual([])
  const signs = Object.fromEntries(
    [...equationsOf(view.state)].map(([label, { sign }]) => [label, sign])
  )
  // Those that pdfTeX writes into the .aux file of the exported note.
  expect(signs).toEqual({
    'eq:loss': '(1)',
    'eq:attention': '(2)',
    'eq:grad': '(3)',
    'eq:first': '(4)',
    'eq:second': '(5)',
    'eq:elbo': '(6)',
    'eq:bellman': '(8)',
    ntxent: '(9)',
    'eq:diffusion': '(11)',
    'eq:forward': '(11a)',
    'eq:backward': '(11b)',
    'eq:svm': '(12)',
    'eq:action': '(15)',
    tdse: '(TDSE)',
    'eq:heat': '(19)',
    'eq:commutator': '(21)',
    'eq:snell': '(22)',
    'eq:abs': '(25)',
    'eq:between': '(27)',
    'eq:zeta': '(30)',
    'eq:fourier': '(31)',
    'eq:did': '(34)',
    'eq:consumer': '(35)',
    'eq:utility': '(35a)',
    'eq:budget': '(35b)',
    'eq:mrs': '(35c)',
    hoeffding: '(39)',
    'eq:nash': '(NE)',
    'eq:mm': '(41)',
    'eq:infected': '(45b)',
    'eq:arrhenius': '(46)',
    'eq:gain': '(49)',
    'eq:softmax': '(54)',
    'eq:entropy': '(56)',
    'eq:f1': '(58)',
    'eq:gcn': '(61)',
  })
})

// ---------------------------------------------------------------------------

const PARTS = [
  '\\begin{align}',
  '\\end{align}',
  '\\begin{equation}',
  '\\end{equation}',
  '\\begin{subequations}',
  '\\end{subequations}',
  '\\begin{gather*}',
  '\\end{gather*}',
  '\\begin{cases}',
  '\\end{cases}',
  '\\begin{alignat}{2}',
  '\\end{alignat}',
  '$$',
  '$',
  '\\[',
  '\\]',
  '\\(',
  '\\)',
  '\\\\',
  '\\\\[2pt]',
  '\\\\[',
  '&',
  '&=',
  '\\label{eq:a}',
  '\\label{b',
  '\\tag{x}',
  '\\tag*{$y$}',
  '\\tag{',
  '\\nonumber',
  '\\eqref{eq:a}',
  '\\ref{',
  '@eq:a',
  ' {#eq:c}',
  '%',
  '\\%',
  '{',
  '}',
  'x^2',
  '_',
  '\\frac{1}{2}',
  '\\newcommand{\\a}[1]{#1#1}',
  '\\newcommand{\\a}{',
  '\\def\\b#1{\\a{#1}\\b{#1}}',
  '\\DeclareMathOperator{\\c}{c}',
  '\\a',
  '\\b{x}',
  '\\intertext{w}',
  'word and word',
  '词',
  '\n',
  '\n',
  '\n\n',
  '\n- ',
  '\n> ',
  '\n    ',
  '\n```\n',
  '\n| a | b |\n| - | - |\n',
  '\\',
]

/** xorshift: the same notes each time. */
function dice(seed: number) {
  let state = (seed * 2654435761) >>> 0 || 1
  return (sides: number) => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state % sides
  }
}

const SEEDS = 100 // 1500 passed as well

describe('whatever is written', () => {
  it('is drawn or shown as it is, and changes nothing', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const roll = dice(seed)
      const count = 1 + roll(25)
      const text = Array.from(
        { length: count },
        () => PARTS[roll(PARTS.length)]
      ).join('')
      const { view, type } = open(text)
      const places = roll(text.length + 1)
      view.dispatch({ selection: { anchor: places } })
      type('a')
      const now = view.state.doc.toString()
      // What comes from typing is the same as what comes from opening it.
      ensureSyntaxTree(view.state, now.length, 5000)
      view.dispatch({ selection: { anchor: 0 } })
      const known = (state = view.state) =>
        [...equationsOf(state)].map(([label, { sign }]) => [label, sign])
      expect(known(), JSON.stringify(now)).toEqual(known(open(now).view.state))
      expect(view.dom.querySelector('.eqn-num')).toBeNull()
      view.destroy()
    }
  }, 120_000)
})

it('is quick in a long note with 300 formulas', () => {
  const words = 'some words that a paper would have between two formulas '
  const one = (i: number) =>
    `${words.repeat(7)}\n\n\\begin{align}\na_{${i}} &= \\sum_i \\R x_i \\label{eq:a${i}} \\\\\nb &= \\frac{1}{${i}} \\nonumber \\\\\nc &= d\n\\end{align}\n\nSee \\eqref{eq:a${i}} and @eq:a1.\n\n`
  const text =
    '\\newcommand{\\R}{\\mathbb{R}}\n\n' +
    Array.from({ length: 300 }, (_, i) => one(i)).join('')
  const { view } = open(text)
  expect(equationsOf(view.state).size).toBe(300)
  const times: number[] = []
  for (let i = 0; i < 60; i++) {
    const start = performance.now()
    view.dispatch({
      changes: { from: 40 + i, insert: 'a' },
      selection: { anchor: 41 + i },
      userEvent: 'input.type',
    })
    times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  const middle = times[30] ?? 0
  console.info(`a key in a note with 300 formulas: ${middle.toFixed(1)} ms`)
  expect(middle).toBeLessThan(60) // about 5; the machine may be busy
}, 60_000)
