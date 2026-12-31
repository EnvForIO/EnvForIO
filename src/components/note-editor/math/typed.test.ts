/**
 * Formulas written as in a paper, `\begin{align} … \end{align}`: whatever is
 * typed, deleted, undone or clicked, the text is what a plain editor would
 * have, but for the one `\end` that comes with a `\begin`.
 */
import { deleteCharBackward, redo } from '@codemirror/commands'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { openNote } from '../test-editor'

type Note = ReturnType<typeof openNote>

/** xorshift: the same each time. */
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

const textOf = ({ view }: Note) => view.state.doc.toString()
const headOf = ({ view }: Note) => view.state.selection.main.head
const erase = (note: Note) =>
  note.press('Backspace') || deleteCharBackward(note.view)
const click = (note: Note, at: number) =>
  note.view.dispatch({ selection: { anchor: at }, userEvent: 'select.pointer' })
const reopen = (note: Note): Note => {
  const [text, head] = [textOf(note), headOf(note)]
  note.view.destroy()
  const next = openNote('')
  next.view.dispatch({ changes: { from: 0, insert: text } })
  const again = openNote(`|${text}`)
  next.view.destroy()
  click(again, head)
  return again
}

const BEGIN = [
  'align',
  'gather*',
  'equation',
  'alignat',
  'subequations',
  'eqnarray',
]

// ---------------------------------------------------------------------------
// One step after the other

// A name cut in two, by a click in its middle, can make one formula of two.
const isTorn = (text: string) =>
  /\\(?:begin|end)\{[a-z]*\*?(?![a-z*}])/.test(text) ||
  /\\begin\{[^\n]*?[a-z]{3}/.test(
    text.replace(/\\(?:begin|end|label)\{[a-z]+\*?\}/g, sign =>
      sign.startsWith('\\begin') ? '\\begin{' : ''
    )
  )

/** One that ends inside of another, or stands in itself, which LaTeX does not
 *  take: behind it the cursor is in no formula. */
function isCrossed(text: string): boolean {
  const open: string[] = []
  for (const [, side, name = ''] of text
    .replace(/%.*/g, '')
    .matchAll(/\\(begin|end)\{([a-z]+\*?)\}/g))
    if (side === 'begin') {
      if (open.includes(name)) return true
      open.push(name)
    } else if (open.length > 0 && open.pop() !== name) return true
  return false
}

/** What a plain editor has after `typed`, and what may differ from it. */
function plainly(text: string, head: number, typed: string): string[] {
  const before = text.slice(0, head) + typed
  const after = text.slice(head)
  const plain = [before + after]
  const line = before.slice(before.lastIndexOf('\n') + 1)
  const begun = /^([\s>]*)\\begin\{([a-z]+\*?)\}$/.exec(line)
  if (begun && typed.endsWith('}') && /^\s*?(?:\n|$)/.test(after))
    plain.push(`${before}\n${begun[1] ?? ''}\\end{${begun[2] ?? ''}}${after}`)
  // A % is a comment in a formula and a sign in a text: with one before a
  // \begin on its line this simple reader cannot tell, so either is right.
  const isUnclear = /%.*\\begin\{/.test(before) || isCrossed(before)
  const ended = /\\end\{([a-z]+\*?)\}$/.exec(line)
  if (ended && typed.endsWith('}') && (isUnclear || !line.includes('%'))) {
    const next = /^[\s>]*\\end\{([a-z]+\*?)\}/.exec(after)
    const had = [
      ...before
        .slice(0, -ended[0].length)
        .replace(/%.*/g, '')
        .matchAll(/(?<!\\)(?:\\\\)*\\(begin|end)\{([a-z]+\*?)\}/g),
    ]
      .filter(([, , name]) => name === ended[1])
      .reduce(
        (all, [, side]) => (side === 'begin' ? all + 1 : Math.max(0, all - 1)),
        0
      )
    // One \end too many, now that this one stands there. An older \begin that
    // is open further up is not that of this formula.
    const dropped = before + after.slice(next?.[0].length ?? 0)
    if (next && next[1] === ended[1] && (isUnclear || had > 0))
      return had === 1 && !isUnclear && !isTorn(before)
        ? [dropped]
        : [dropped, ...plain]
  }
  return plain
}

it('never writes more than the one end, whatever is done', () => {
  for (let seed = 1; seed <= 250; seed++) {
    const roll = dice(seed)
    const pick = (all: readonly string[]) => all[roll(all.length)] ?? ''
    let note = openNote('')
    const done: string[] = []
    for (let i = 0; i < 40; i++) {
      const text = textOf(note)
      const head = headOf(note)
      // A bracket right behind the cursor is stepped over, as anywhere.
      const kind = /^[})\]]/.test(text.slice(head)) ? 18 : roll(20)
      let expected: string[]
      if (kind < 3) {
        const name = pick(BEGIN)
        const typed = `${kind === 0 && head > 0 ? '\n' : ''}\\begin{${name}}`
        done.push(typed)
        if (typed.startsWith('\n')) note.press('Enter')
        const [now, at] = [textOf(note), headOf(note)]
        note.type(typed.trim())
        expected = plainly(now, at, typed.trim())
      } else if (kind < 7) {
        const open = [...text.matchAll(/\\begin\{([a-z]+\*?)\}/g)]
        const typed = `\\end{${open[roll(open.length || 1)]?.[1] ?? 'align'}}`
        done.push(typed)
        note.type(typed)
        expected = plainly(text, head, typed)
      } else if (kind < 11) {
        const typed = pick([
          'a ',
          '&= b',
          '\\\\',
          ' % c d',
          '\\label{x}',
          '7',
          ' % \\end{align}',
        ])
        done.push(typed)
        note.type(typed)
        expected = plainly(text, head, typed)
      } else if (kind < 14) {
        done.push('<Enter>')
        note.press('Enter')
        const line = text.slice(text.lastIndexOf('\n', head - 1) + 1, head)
        const indent = /^\s*/.exec(line)?.[0] ?? ''
        expected = [`${text.slice(0, head)}\n${indent}${text.slice(head)}`]
      } else if (kind < 16) {
        // A pair, and the spaces before a line, go at once.
        if (/(?:[{([]|(?:^|\n)[ \t]+)$/.test(text.slice(0, head))) continue
        done.push('<Back>')
        erase(note)
        expected = [text.slice(0, Math.max(0, head - 1)) + text.slice(head)]
      } else if (kind < 17) {
        done.push('<Undo><Redo>')
        note.undo()
        if (textOf(note) !== text) redo(note.view)
        expected = [text]
      } else if (kind < 18) {
        done.push('<Undo>')
        note.undo()
        expected = [textOf(note)]
      } else if (kind < 19) {
        done.push('<click>')
        click(note, roll(text.length + 1))
        expected = [text]
      } else {
        done.push('<open again>')
        note = reopen(note)
        expected = [text]
      }
      // Outside of formulas Enter clears spaces; the indent has its own test.
      const tidy = (words: string) =>
        kind >= 11 && kind < 14 ? words.replace(/[ \t]*\n[ \t]*/g, '\n') : words
      expect(
        expected.map(tidy),
        `${seed}: ${done.join('')} ${JSON.stringify([text, head, textOf(note), expected])}`
      ).toContain(tidy(textOf(note)))
    }
    note.view.destroy()
  }
}, 120_000)

// ---------------------------------------------------------------------------
// Whole formulas

const LINES = [
  ['\\begin{align}', 'a &= b \\\\', 'c &= d', '\\end{align}'],
  ['\\begin{align}', '\\label{x}', 'a &= b % c', '\\\\ c', '\\end{align}'],
  ['\\begin{gather*}', 'a \\\\[2pt]', 'b', '\\end{gather*}'],
  ['\\begin{alignat}{2}', 'a &= b & c &= d', '\\end{alignat}'],
  ['\\begin{eqnarray}', 'a &=& b \\\\', 'c &=& d', '\\end{eqnarray}'],
  [
    '\\begin{equation}',
    '\\begin{aligned}',
    'a &= b \\\\',
    'c &= d',
    '\\end{aligned}',
    '\\end{equation}',
  ],
  [
    '\\begin{subequations}',
    '\\begin{align}',
    'a &= b',
    '\\end{align}',
    'some words',
    '\\begin{align}',
    'c',
    '\\end{align}',
    '\\end{subequations}',
  ],
  [
    '\\begin{multline}',
    'a',
    '% closes with \\end{multline}',
    '\\\\ b',
    '\\end{multline}',
  ],
]
const AROUND: [string, string][] = [
  ['', ''],
  ['Words above\n\n', '\n\nand below'],
  ['', '\n\n\\begin{align}\nz\n\\end{align}'],
]

it('leaves exactly what was typed, with every detour on the way', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const roll = dice(seed)
    const lines = LINES[roll(LINES.length)] ?? []
    const [above, below] = AROUND[roll(AROUND.length)] ?? ['', '']
    let note = openNote(`|${above}${below}`)
    click(note, above.length)
    const done: string[] = []
    const type = (words: string) => {
      const [text, head] = [textOf(note), headOf(note)]
      note.type(words)
      done.push(words)
      const kind = roll(7)
      if (kind === 0) {
        for (let i = 0; i < 8 && textOf(note) !== text; i++) note.undo()
        if (textOf(note) !== text) while (redo(note.view));
        else {
          done.push('<undone>')
          click(note, head)
          note.type(words)
        }
      } else if (kind === 1) {
        const at = headOf(note)
        click(note, 0)
        click(note, at)
        done.push('<click away and back>')
      } else if (kind === 2) {
        note = reopen(note)
        done.push('<open again>')
      } else if (kind === 3 && !/[{([]$/.test(words)) {
        note.type('q')
        erase(note)
        done.push('q<Back>')
      }
    }
    lines.forEach((line, i) => {
      const cut = /^\\end/.test(line) && roll(2) === 0 ? 5 + roll(4) : 0
      if (cut > 0) {
        type(line.slice(0, cut))
        type(line.slice(cut))
      } else type(line)
      if (i < lines.length - 1) note.press('Enter')
    })
    note.press('Enter')
    type('The text after it.')
    expect(textOf(note), `${seed}: ${done.join(' ')}`).toBe(
      `${above}${lines.join('\n')}\nThe text after it.${below}`
    )
    note.view.destroy()
  }
}, 120_000)

describe('one end', () => {
  const OPEN = '\\begin{align}\na &= b\n|\n\\end{align}'

  it('when it is typed again after Ctrl+Z', () => {
    const note = openNote(OPEN)
    const once = '\\begin{align}\na &= b\n\\end{align}|'
    const before = textOf(note)
    note.type('\\end{align}')
    expect(note.read()).toBe(once)
    for (let i = 0; i < 5 && textOf(note) !== before; i++) note.undo()
    expect(textOf(note)).toBe(before)
    while (redo(note.view));
    expect(note.read()).toBe(once)
    for (let i = 0; i < 5 && textOf(note) !== before; i++) note.undo()
    click(note, 0)
    click(note, before.lastIndexOf('\n'))
    note.type('\\end{align}')
    expect(note.read()).toBe(once)
  })

  it('after undo, redo and undo', () => {
    const note = openNote(OPEN)
    note.type('\\end{align}')
    note.undo()
    redo(note.view)
    note.undo()
    expect(note.read()).toBe(OPEN)
    note.type('\\end{align}')
    expect(note.read()).toBe('\\begin{align}\na &= b\n\\end{align}|')
  })

  it('whatever is open further up in the note', () => {
    for (const above of [
      'Use \\begin{align} for it.',
      '\\begin{align} a &= b',
      '```tex\n\\begin{align}\na\n```',
      '    \\begin{align} in code',
      '$$ \\begin{align} $$',
    ]) {
      const note = openNote(`${above}\n\n${OPEN}`)
      note.type('\\end{align}')
      expect(note.read()).toBe(
        `${above}\n\n\\begin{align}\na &= b\n\\end{align}|`
      )
    }
  })

  it('but not that of the formula around, whatever words are in it', () => {
    const text = (end: string) =>
      `$$\n\\begin{cases} xyz\n\\begin{cases} xyz\n${end}\n\\end{cases}\n$$`
    const note = openNote(text('|'))
    note.type('\\end{cases}')
    expect(note.read()).toBe(text('\\end{cases}|'))
  })

  it('from an input method, a paste and at two places', async () => {
    const given = openNote(OPEN)
    given.view.dispatch(given.view.state.replaceSelection('\\end{align}'), {
      userEvent: 'input.paste',
    })
    expect(given.read()).toBe('\\begin{align}\na &= b\n\\end{align}|')

    const composed = openNote(OPEN)
    composed.view.dispatch(
      composed.view.state.replaceSelection('\\end{align}'),
      { userEvent: 'input.type.compose' }
    )
    composed.view.contentDOM.dispatchEvent(
      new CompositionEvent('compositionend', { data: '\\end{align}' })
    )
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(composed.read()).toBe('\\begin{align}\na &= b\n\\end{align}|')

    const one = '\\begin{align}\na\n\n\\end{align}'
    const two = openNote(`|${one}\n\n${one}`)
    const second = one.length + 2
    two.view.dispatch({
      changes: [16, second + 16].map(from => ({
        from,
        insert: '\\end{align}',
      })),
      userEvent: 'input.type',
    })
    const closed = '\\begin{align}\na\n\\end{align}'
    expect(textOf(two)).toBe(`${closed}\n\n${closed}`)
  })

  it('and both where each has its begin, or something stands between', () => {
    for (const [text, after] of [
      [
        '\\begin{align}\n% closes with |\n\\end{align}',
        '\\begin{align}\n% closes with \\end{align}|\n\\end{align}',
      ],
      [
        '\\begin{align}\na |% why\n\\end{align}',
        '\\begin{align}\na \\end{align}|% why\n\\end{align}',
      ],
      [
        '\\begin{equation}\n\\begin{aligned}\n\\begin{aligned} a \\end{aligned}\n|\n\\end{aligned}\n\\end{equation}',
        null,
      ],
      [
        '$$\n\\begin{aligned}\n\\begin{aligned}\na\n|\n\\end{aligned}\n\\end{aligned}\n$$',
        null,
      ],
    ] as const) {
      const note = openNote(text)
      if (after !== null) {
        note.type('\\end{align}')
        expect(note.read()).toBe(after)
      }
    }
    const nested = openNote(
      '$$\n\\begin{aligned}\n\\begin{aligned}\na\n|\n\\end{aligned}\n$$'
    )
    nested.type('\\end{aligned}')
    expect(nested.read()).toBe(
      '$$\n\\begin{aligned}\n\\begin{aligned}\na\n\\end{aligned}|\n\\end{aligned}\n$$'
    )
  })
})

describe('Enter', () => {
  it('is a new line in its list or quote', () => {
    for (const [first, rest] of [
      ['- ', '  '],
      ['> ', '> '],
      ['1. ', '   '],
      ['> - ', '>   '],
    ] as const) {
      const note = openNote(`${first}|`)
      const lines = [
        '\\begin{align}',
        'a &= b \\\\',
        '  c &= d',
        'e',
        '\\end{align}',
      ]
      for (const line of lines) {
        if (line !== '\\begin{align}') note.press('Enter')
        note.type(line)
      }
      expect(note.read()).toBe(
        `${first}\\begin{align}\n${rest}a &= b \\\\\n${rest}  c &= d\n${rest}  e\n${rest}  \\end{align}|`
      )
    }
  })

  it('adds no sign to a row', () => {
    const note = openNote('|')
    note.type('\\begin{align}')
    note.press('Enter')
    note.type('a &= b')
    note.press('Enter')
    note.press('Enter')
    expect(note.read()).toBe('\\begin{align}\na &= b\n\n|\n\\end{align}')
  })
})

it('adds the end after an input method, too', async () => {
  const note = openNote('|')
  note.view.dispatch(note.view.state.replaceSelection('\\begin{align}'))
  note.view.contentDOM.dispatchEvent(
    new CompositionEvent('compositionend', { data: '{align}' })
  )
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(note.read()).toBe('\\begin{align}|\n\\end{align}')
  expect(note.view).toBeInstanceOf(EditorView)
})
