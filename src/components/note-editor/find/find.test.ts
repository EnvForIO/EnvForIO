import { undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { beforeEach, expect, it, vi } from 'vitest'
import { shutSections, foldsOf } from '../folding/folds'
import { applyOutside } from '../outside'
import { sectionsOf } from '../outline/sections'
import { isActive } from '../preview/active'
import { openNote } from '../test-editor'
import {
  change,
  close,
  open,
  openWith,
  replaceAll,
  replaceOne,
  step,
} from './actions'
import { findIn } from './pattern'
import { finding } from './state'

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))
beforeEach(() => toast.mockClear())

const ways = { isCase: false, isWhole: false }
const start = (text: string, words: string, more = {}) => {
  const note = openNote(`|${text}`) // the first bar is the cursor
  open(note.view)
  change(note.view, { ...ways, text: words, ...more })
  return note
}
const place = (view: EditorView) => {
  const { at, hits } = view.state.field(finding)
  return `${at + 1} of ${hits.length}`
}
const shown = (view: EditorView) => {
  const { at, hits } = view.state.field(finding)
  const hit = hits[at]
  return hit && view.state.sliceDoc(hit.from - 2, hit.to + 2)
}
const text = (view: EditorView) => view.state.doc.toString()

it('matches case, whole words and signs as they are', () => {
  const found = (body: string, words: string, more = {}) =>
    findIn(body, { text: words, ...ways, ...more }).map(({ from }) => from)
  expect(found('Dice dice', 'dice')).toEqual([0, 5])
  expect(found('Dice dice', 'dice', { isCase: true })).toEqual([5])
  expect(found('dices dice_1 dice', 'dice', { isWhole: true })).toEqual([13])
  expect(found('a.b axb $x^2$', 'a.b')).toEqual([0])
  expect(found('$x^2$', 'x^2')).toEqual([1])
  expect(found('p=0.05 (p)', '(p)', { isWhole: true })).toEqual([7])
  // Chinese signs are borders themselves.
  expect(found('用Dice计算，大模型的Dices', 'dice', { isWhole: true })).toEqual(
    [1]
  )
  expect(found('大模型的', '模型', { isWhole: true })).toEqual([1])
})

it('goes through them in a circle, from the cursor on', () => {
  const { view } = openNote('one a two a| three a')
  open(view)
  change(view, { ...ways, text: 'a' }, 9)
  expect(place(view)).toBe('2 of 3')
  step(view, 1)
  step(view, 1)
  expect(place(view)).toBe('1 of 3')
  step(view, -1)
  expect(place(view)).toBe('3 of 3')
  view.dispatch({ selection: { anchor: 5 }, userEvent: 'select.pointer' })
  step(view, 1)
  expect(place(view)).toBe('2 of 3')
})

it('follows what another program changes', () => {
  const { view } = start('a\n\nb a\n\na', 'a')
  step(view, 1)
  expect(place(view)).toBe('2 of 3')
  applyOutside(view, {
    id: 1,
    from: text(view),
    text: `a new\n\n${text(view)}`,
  })
  expect(place(view)).toBe('3 of 4')
  applyOutside(view, { id: 2, from: text(view), text: 'nothing' })
  expect(place(view)).toBe('0 of 0')
})

it('opens the source of what is drawn, and only of the one shown', () => {
  const note =
    'x\n\n$\\alpha_1$ then [@alpha2020x, p. 4] and [label](http://alpha.org) **alpha**'
  const { view } = start(note, 'alpha')
  const isOpen = (words: string) => {
    const from = note.indexOf(words)
    return isActive(view.state, from, from + words.length)
  }
  expect(isOpen('$\\alpha_1$')).toBe(true)
  expect(isOpen('[@alpha2020x, p. 4]')).toBe(false)
  step(view, 1)
  expect(isOpen('$\\alpha_1$')).toBe(false)
  expect(isOpen('[@alpha2020x, p. 4]')).toBe(true)
  step(view, 1)
  expect(isOpen('[label](http://alpha.org)')).toBe(true)
  step(view, 1)
  expect(isOpen('**alpha**')).toBe(false) // it is seen as it is
  close(view)
  expect(view.state.sliceDoc(view.state.selection.main.from)).toBe('alpha**')
})

it('opens the fold that a match is in', () => {
  const { view } = openNote('# N\n\n## A\nword\n\n## B\nword\n')
  view.dispatch(shutSections(view.state, sectionsOf(view.state.doc)))
  open(view)
  change(view, { ...ways, text: 'word' }, 0)
  expect(foldsOf(view.state)).toHaveLength(1)
  step(view, 1)
  expect(foldsOf(view.state)).toHaveLength(0)
})

it('replaces one by one, also a name, and goes on behind it', () => {
  const { view } = start('dice [[dice]] dice', 'dice')
  replaceOne(view, 'dices')
  expect(shown(view)).toBe('[[dice]]')
  replaceOne(view, 'Dice')
  expect(text(view)).toBe('dices [[Dice]] dice')
  expect(place(view)).toBe('3 of 3')
  undo(view)
  expect(text(view)).toBe('dices [[dice]] dice')
})

it('replaces all in one step but names that lead somewhere', () => {
  const note = [
    'net [[net]] [[net|net]] [net](net.html) https://net.org <https://net.org>',
    '[@net2020x, net] @{net} ![net](net.png) ![[net.png]] `net` $net$',
    'x[^net] $$a$$ and @eq:net',
    '',
    '$$',
    'net',
    '$$ {#eq:net}',
    '',
    '[^net]: net',
  ].join('\n')
  const { view } = start(note, 'net')
  replaceAll(view, 'NN')
  expect(text(view)).toBe(
    [
      'NN [[net]] [[net|NN]] [NN](net.html) https://net.org <https://net.org>',
      '[@net2020x, NN] @{net} ![NN](net.png) ![[net.png]] `NN` $NN$',
      'x[^net] $$a$$ and @eq:net',
      '',
      '$$',
      'NN',
      '$$ {#eq:net}',
      '',
      '[^net]: NN',
    ].join('\n')
  )
  const [said, { description }] = toast.mock.calls.at(-1) ?? []
  expect(said).toBe('9 places replaced in this note')
  expect(description).toMatch(/^13 were left as they are/)
  undo(view)
  expect(text(view)).toBe(note)
})

it('leaves addresses in HTML, tags and fields', () => {
  const note = [
    '<a href="net.html" title="net">net</a> <img src=net.png> #net #a/net',
    '{{net}} `#net {{net}}` $x_{{net}}$ net#net',
    '<div>',
    "<a href='https://net.org'>net</a>",
    '</div>',
  ].join('\n')
  const { view } = start(note, 'net')
  replaceAll(view, 'NN')
  expect(text(view)).toBe(
    [
      '<a href="net.html" title="NN">NN</a> <img src=net.png> #net #a/net',
      '{{net}} `#NN {{NN}}` $x_{{NN}}$ NN#NN',
      '<div>',
      "<a href='https://net.org'>NN</a>",
      '</div>',
    ].join('\n')
  )
  expect(toast.mock.calls.at(-1)?.[1].description).toMatch(/^6 were left/)
})

it('leaves the names of equations in LaTeX, too', () => {
  const note = [
    '\\begin{align}',
    'net &= 1 \\label{eq:net} \\\\',
    '#net',
    '\\end{align}',
    '',
    'see \\eqref{eq:net} and $\\ref{eq:net} net$',
  ].join('\n')
  const { view } = start(note, 'net')
  replaceAll(view, 'NN')
  expect(text(view)).toBe(
    note
      .replace('net &=', 'NN &=')
      .replace('#net', '#NN')
      .replace(' net$', ' NN$')
  )
})

it('leaves the commands and environments of formulas', () => {
  const note = [
    'in $x \\in A, \\sin t_{in} \\text{in}$ and \\(\\min_{in} \\inn\\) `\\in`',
    '',
    '\\newcommand{\\inn}{\\sin in}',
    '',
    '\\begin{align}',
    'in \\\\in',
    '\\end{align}',
    '',
    '\\begin{gather}',
    'in',
  ].join('\n')
  const { view } = start(note, 'in')
  replaceAll(view, 'NN')
  expect(text(view)).toBe(
    [
      'NN $x \\in A, \\sin t_{NN} \\text{NN}$ and \\(\\min_{NN} \\inn\\) `\\NN`',
      '',
      '\\newcommand{\\inn}{\\sin NN}',
      '',
      '\\begin{align}',
      'NN \\\\NN',
      '\\end{align}',
      '',
      '\\begin{gather}',
      'NN',
    ].join('\n')
  )
  expect(toast.mock.calls.at(-1)?.[1].description).toMatch(/^8 were left/)
  change(view, { text: 'align' })
  replaceAll(view, 'gather')
  expect(text(view)).toContain('\\begin{align}')
  expect(toast.mock.calls.at(-1)?.[0]).toBe('Nothing replaced')
})

it('replaces whole commands when they are asked for', () => {
  const all = (note: string, words: string, by: string) => {
    const { view } = start(note, words)
    replaceAll(view, by)
    return text(view)
  }
  expect(all('$\\alpha_1 + \\alpha$', '\\alpha', '\\beta')).toBe(
    '$\\beta_1 + \\beta$'
  )
  expect(all('$\\in \\int \\infty$', '\\in', '\\ni')).toBe(
    '$\\ni \\int \\infty$'
  )
  // Another command, though the case of letters does not count.
  expect(all('$\\delta \\Delta$', '\\delta', '\\eta')).toBe('$\\eta \\Delta$')
  expect(all('$\\alpha x \\alpha y$', '\\alpha x', 'z')).toBe('$z \\alpha y$')
  const own = '\\begin{align}\na \\\\\n\\end{align}'
  expect(all(own, '\\begin', '\\x')).toBe(own)
  expect(all(own, '\\', '/')).toBe(own)
  expect(all(own, '\\begin{align}', '\\begin{gather}')).toContain('{gather}\na')
})

it('replaces a part of a command by hand', () => {
  const { view } = start('$\\sin x$', 'in')
  replaceOne(view, 'inh')
  expect(text(view)).toBe('$\\sinh x$')
})

it('says so when only names have it', () => {
  const { view } = start('[[net]]', 'net')
  replaceAll(view, 'NN')
  expect(text(view)).toBe('[[net]]')
  expect(toast.mock.calls.at(-1)?.[0]).toBe('Nothing replaced')
})

it('keeps a table a table', () => {
  const { view } = start('| a-b | x |\n|-----|---|\n| 1-2 | y |', '-')
  expect(place(view)).toBe('1 of 2') // not those of the |---| line
  replaceAll(view, '|')
  expect(text(view)).toMatch(
    /^\| a\\\|b +\| x \|\n\|-----\|---\|\n\| 1\\\|2 +\| y \|$/
  )
  undo(view)
  expect(text(view)).toContain('| a-b | x |')
})

it('leaves folds shut when all is replaced', () => {
  const { view } = openNote('# N\n\n## A\nword\n\n## B\nword\n')
  open(view)
  change(view, { ...ways, text: 'word' }, 0)
  view.dispatch(shutSections(view.state, sectionsOf(view.state.doc)))
  replaceAll(view, 'other')
  expect(text(view)).toBe('# N\n\n## A\nother\n\n## B\nother\n')
  expect(foldsOf(view.state)).toHaveLength(2)
})

it('begins with the words of a search among the notes', () => {
  const { view } = openNote('one two\nthreshold one')
  openWith(view, 'one threshold')
  expect(shown(view)).toContain('threshold')
  openWith(view, 'one two')
  expect(place(view)).toBe('1 of 1')
  const other = openNote('nothing')
  openWith(other.view, 'elsewhere')
  expect(other.view.state.field(finding).isOpen).toBe(false)
})

it('closes with Escape before anything else hears of it', () => {
  const { view, press } = start('a a', 'a')
  expect(press('Escape')).toBe(true)
  expect(view.state.field(finding).isOpen).toBe(false)
  press('Escape') // the selection
  expect(press('Escape')).toBe(false)
})

it('is quick with 800 matches in 20,000 words, 200 headings and tables', () => {
  const part = (i: number) =>
    `## Part ${i}\n\n${'Some words about the threshold that we set. '.repeat(4)}\n\n${'Other text goes on here for a while. '.repeat(9)}\n\n`
  const table = '| threshold | b |\n|---|---|\n| 1 | 2 |\n\n'
  const { view } = openNote(
    `# N\n\n${Array.from({ length: 200 }, (_, i) => part(i) + (i % 20 ? '' : table)).join('')}`
  )
  open(view)
  const time = (act: () => void) => {
    const from = performance.now()
    act()
    return performance.now() - from
  }
  const looking = time(() => change(view, { ...ways, text: 'threshold' }, 0))
  expect(place(view)).toBe('1 of 810')
  const replacing = time(() => replaceAll(view, 'limit'))
  console.info(`looking ${looking | 0} ms, replacing ${replacing | 0} ms`)
  expect(text(view)).not.toContain('threshold')
  expect(looking).toBeLessThan(1000)
  expect(replacing).toBeLessThan(3000)
  undo(view)
  expect(text(view)).toContain('threshold')
})
