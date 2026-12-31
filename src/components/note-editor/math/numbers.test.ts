import { ensureSyntaxTree } from '@codemirror/language'
import { describe, expect, it } from 'vitest'
import equations from '../../../../src-tauri/src/domain/notes/equation_cases.json'
import formulas from '../../../../src-tauri/src/domain/notes/formula_cases.json'
import { openNote } from '../test-editor'
import { piecesOf, said } from './drawable'
import { drawnAt, equationsOf } from './numbers'

function stateOf(text: string) {
  const { view } = openNote(`|${text}`) // the cursor is at the first bar
  const tree = ensureSyntaxTree(view.state, text.length, 5000)
  view.dispatch({ selection: { anchor: 0 } })
  if (!tree) throw new Error('not parsed')
  return { state: view.state, tree }
}

function blocksIn(text: string) {
  const { state, tree } = stateOf(text)
  const found: { from: number; to: number }[] = []
  tree.iterate({
    enter: ({ name, from, to }) => {
      if (name === 'BlockMath' && drawnAt(state, from)) found.push({ from, to })
    },
  })
  return { state, found }
}

it.each(formulas)('finds the formulas of $text as Rust does', given => {
  const { found } = blocksIn(given.text)
  expect(found.map(({ from, to }) => given.text.slice(from, to))).toEqual(
    given.formulas
  )
  const within: string[] = []
  stateOf(given.text).tree.iterate({
    enter: ({ name, from, to }) => {
      if (name === 'InlineMath' && given.text[from] === '\\')
        within.push(given.text.slice(from, to))
      if (name === 'MaybeMath') within.push(`?${given.text.slice(from, to)}`)
    },
  })
  expect(within).toEqual('within' in given ? given.within : [])
})

describe('numbers as Rust and LaTeX count them', () => {
  it.each(equations)('in $text', ({ text, labels, numbers, shown }) => {
    const { state, found } = blocksIn(text)
    const known = [...equationsOf(state)]
    expect(known.map(([label]) => label)).toEqual(labels)
    expect(known.map(([, { number }]) => number)).toEqual(numbers)
    const signs = found.flatMap(({ from }) => {
      const drawn = drawnAt(state, from)
      if (!drawn) return []
      const { signs = [], whole = null } = drawn.numbers ?? {}
      const all = [...signs.flat(), drawn.scan.isGroup ? null : whole]
      return all.filter(sign => sign !== null).map(said)
    })
    expect(signs).toEqual(shown)
  })

  it('never lets KaTeX count', () => {
    for (const { text } of [...equations, ...formulas]) {
      const { state, found } = blocksIn(text)
      for (const { from } of found) {
        const drawn = drawnAt(state, from)
        for (const piece of drawn ? piecesOf(drawn) : [])
          if ('tex' in piece)
            expect(piece.tex).not.toMatch(
              /\\begin\{(?:equation|align|gather|alignat|multline)\}/
            )
      }
      expect(document.querySelector('.eqn-num')).toBeNull()
    }
  })
})

it('sees what is closed or opened far below', () => {
  const words = Array.from({ length: 300 }, (_, i) => `Words ${i}.`).join(
    '\n\n'
  )
  const { view } = openNote(`|\\begin{align}\na\n\n${words}`)
  const count = () => {
    ensureSyntaxTree(view.state, view.state.doc.length, 5000)
    view.dispatch({ selection: { anchor: 0 } })
    return drawnAt(view.state, 0) ? 1 : 0
  }
  expect(count()).toBe(0)
  const { length } = view.state.doc
  view.dispatch({ changes: { from: length, insert: '\n\n\\end{align}' } })
  expect(count()).toBe(1)
  view.dispatch({ changes: { from: length, to: view.state.doc.length } })
  expect(count()).toBe(0)
  view.dispatch({
    changes: { from: length, insert: '\n\n\\begin{align}\nb\n\\end{align}' },
  })
  expect(count()).toBe(0)
})
