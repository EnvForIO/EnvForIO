import { type Tree, TreeFragment } from '@lezer/common'
import { highlightTree } from '@lezer/highlight'
import { expect, it } from 'vitest'
import { noteHighlight } from '../markdown/highlight'
import { python } from './python'

const { parser } = python().language

function colours(tree: Tree): string[] {
  const found: string[] = []
  highlightTree(tree, noteHighlight, (from, to, name) =>
    found.push(`${from} ${to} ${name}`)
  )
  return found
}

/** All trees in it, to see which are used again. */
function parts(tree: Tree, found = new Set<unknown>()): Set<unknown> {
  found.add(tree)
  for (const child of tree.children)
    if ('children' in child) parts(child, found)
    else found.add(child)
  return found
}

function change(
  text: string,
  tree: Tree,
  from: number,
  to: number,
  put: string
) {
  const next = text.slice(0, from) + put + text.slice(to)
  const fragments = TreeFragment.applyChanges(TreeFragment.addTree(tree), [
    { fromA: from, toA: to, fromB: from, toB: from + put.length },
  ])
  return { text: next, tree: parser.parse(next, fragments) }
}

const session = (n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `>>> def f${i}(x):\n...     return "${i}"\n>>> f${i}(1)\n'if ${i}'\n`
  ).join('')

it('goes on from the tree there was when a key is typed after a prompt', () => {
  const text = session(1500)
  const tree = parser.parse(text)
  const at = text.indexOf('f700(1)') + 4
  const typed = change(text, tree, at, at, 'x')
  const old = parts(tree)
  const all = [...parts(typed.tree)]
  const kept = all.filter(part => old.has(part)).length
  expect(kept / all.length).toBeGreaterThan(0.8)
  expect(colours(typed.tree)).toEqual(colours(parser.parse(typed.text)))
})

it('reads the same as from the start, whatever is changed', () => {
  let seed = 7
  const random = (n: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  const PUT = [
    '>>> ',
    '... ',
    '\n',
    'if x:',
    '"',
    '"""',
    '',
    '',
    'y',
    '>>> y = 1\n',
  ]
  let text = session(60)
  let tree = parser.parse(text)
  for (let i = 0; i < 250; i++) {
    // Often at the start of a line or at that of the block, where prompts are.
    const near = random(8) === 0 ? 0 : random(text.length)
    const from = random(2) ? near : text.lastIndexOf('\n', near) + 1
    const to = Math.min(text.length, from + random(6))
    ;({ text, tree } = change(
      text,
      tree,
      from,
      to,
      PUT[random(PUT.length)] ?? ''
    ))
    expect(colours(tree), `after ${i}`).toEqual(colours(parser.parse(text)))
  }
})
