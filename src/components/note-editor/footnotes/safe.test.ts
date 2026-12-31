/**
 * A footnote is written, changed in another program meanwhile and deleted:
 * nothing else in the note changes, whatever stands at its end.
 */
import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { allFootnotes } from './find'
import { readWords } from './words'
import { askForWords, deleteTexts } from './write'

beforeEach(() => {
  vi.spyOn(EditorView.prototype, 'coordsAtPos').mockReturnValue(new DOMRect())
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

/** As the field reads it: with the whole note parsed, however busy the PC. */
const wordsOf = (state: EditorState, key: string): string => {
  const found = allFootnotes(state)?.texts.get(key)
  return found ? readWords(state, found) : ''
}

const TABLE = '| a | b |\n|---|---|\n| 1 | 2 |'

function open(text: string) {
  const note = openNote(`|${text}`) // the bar is the cursor
  const { view } = note
  ensureSyntaxTree(view.state, text.length, 5000)
  const field = () => {
    const found = document.querySelector('textarea')
    if (!found) throw new Error('No field')
    return found
  }
  const doc = () => view.state.doc.toString()
  let changes = 0
  return {
    ...note,
    doc,
    field,
    ask: (key: string, isNew = false) =>
      askForWords(view, key, () => new DOMRect(), isNew),
    /** As the browser does it: the field has the new text, then tells. */
    write(words: string) {
      field().value = words
      field().dispatchEvent(new InputEvent('input', { bubbles: true }))
    },
    outside(change: (text: string) => string) {
      const from = doc()
      applyOutside(view, { id: ++changes, from, text: change(from) })
    },
    leave: () => field().dispatchEvent(new FocusEvent('blur')),
    press: (key: string) =>
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      ),
  }
}

describe('at a table', () => {
  it.each([
    [`x[^1]\n\n${TABLE}`, `x[^1]\n\n${TABLE}\n\n[^1]: from the text`],
    [`x[^1]\n\n${TABLE}\n`, `x[^1]\n\n${TABLE}\n\n[^1]: from the text\n`],
    [
      `x[^1]\n\n[^0]: a\n${TABLE}`,
      `x[^1]\n\n[^0]: a\n[^1]: from the text\n${TABLE}`,
    ],
  ])('the words stand below it, and undo takes them back', (before, after) => {
    const note = open(before)
    note.ask('1')
    note.write('from')
    note.write('from the text')
    expect(note.doc()).toBe(after)
    note.press('Enter')
    note.undo()
    expect(note.doc()).toBe(before)
  })

  it('deleting them leaves the table', () => {
    const note = open(`x\n\n${TABLE}\n\n[^1]: one`)
    deleteTexts(note.view, ['1'])
    expect(note.doc()).toBe(`x\n\n${TABLE}`)
    note.undo()
    expect(note.doc()).toBe(`x\n\n${TABLE}\n\n[^1]: one`)
  })

  it('does not make one table of two when what is between them goes', () => {
    const note = open(`${TABLE}\n[^1]: one\n${TABLE}`)
    deleteTexts(note.view, ['1'])
    expect(note.doc()).toBe(`${TABLE}\n\n${TABLE}`)
  })
})

describe('the open field and another program', () => {
  it('shows what was changed there, and goes on from it', () => {
    const note = open('a[^1]\n\nb\n')
    note.ask('1')
    note.write('abc')
    note.outside(text => text.replace('abc', 'abc by another'))
    expect(note.field().value).toBe('abc by another')
    note.write('abc by another hand')
    expect(note.doc()).toBe('a[^1]\n\nb\n\n[^1]: abc by another hand\n')
  })

  it('writes nothing by being left', () => {
    const note = open('a[^1]\n\nb\n')
    note.ask('1')
    note.write('abc')
    note.outside(text => text.replace('abc', 'other'))
    note.leave()
    expect(note.doc()).toBe('a[^1]\n\nb\n\n[^1]: other\n')
  })

  it('keeps both when an input method was at work', () => {
    const note = open('a[^1]\n')
    note.ask('1')
    note.write('one two')
    note.field().value = 'one two 中文'
    note.field().dispatchEvent(new InputEvent('input', { isComposing: true }))
    note.outside(text => text.replace('one', 'ONE'))
    expect(note.field().value).toBe('one two 中文') // not under its hands
    note.field().dispatchEvent(new CompositionEvent('compositionend'))
    expect(note.doc()).toBe('a[^1]\n\n[^1]: ONE two 中文\n')
    expect(note.field().value).toBe('ONE two 中文')
  })

  it('follows a footnote deleted there, and can write it again', () => {
    const note = open('a[^1]\n')
    note.ask('1')
    note.write('one')
    note.outside(() => 'a[^1]\n')
    expect(note.field().value).toBe('')
    note.write('two')
    expect(note.doc()).toBe('a[^1]\n\n[^1]: two\n')
  })

  it('leaves alone what was put after the footnote', () => {
    const note = open('a[^1]')
    note.ask('1')
    note.write('one')
    note.outside(text => `${text}\n\n# More`)
    note.write('')
    expect(note.doc()).toContain('# More')
    note.write('two')
    expect(wordsOf(note.view.state, '1')).toBe('two')
  })
})

it('keeps the words with Escape', () => {
  const note = open('a[^1]')
  note.ask('1')
  note.write('one')
  note.press('Escape')
  expect(document.querySelector('textarea')).toBeNull()
  expect(note.doc()).toBe('a[^1]\n\n[^1]: one')
})

it('writes further lines into the quote or list the footnote is in', () => {
  const note = open('> a[^1]\n>\n> [^1]:\n\nb')
  note.ask('1')
  note.write('one\n\n> two')
  expect(note.doc()).toBe('> a[^1]\n>\n> [^1]: one\n>\n>     > two\n\nb')
  expect(wordsOf(note.view.state, '1')).toBe('one\n\n> two')
  note.write('')
  expect(note.doc()).toBe('> a[^1]\n>\n> [^1]:\n\nb')
})

// ---------------------------------------------------------------------------

describe('at random', () => {
  const PARTS = [
    'Words here.',
    '# Head',
    TABLE,
    `> quote\n> ${TABLE.replaceAll('\n', '\n> ')}`,
    `- point\n\n  ${TABLE.replaceAll('\n', '\n  ')}`,
    '- one\n  - two',
    '> a quote',
    '```py\na = [^b]\n```',
    '$$\nx^2\n$$',
    '    code',
    '<!-- a comment -->',
    '***',
    '[^o]: other\n\n    more',
  ]
  const LAST = [
    ...PARTS,
    '```\nleft open',
    '$$\nleft open',
    '<!-- left open',
    '- ```\n  left open',
    '<div>\nhtml',
    '<pre>\nleft open',
  ]
  const WORDS = [
    'one',
    'one two',
    'a | b',
    'a\nb',
    'a\n\nb',
    'a\n\n- b\n- c',
    'a\n\n```\nb',
    '> q\n> r',
    '1. x',
    '$x$ [^z] ^[y]',
    '中文\n  b',
    'a\n| b |\n|---|\n| c |',
  ]

  it('nothing else changes', async () => {
    let seed = 7
    const roll = (sides: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return (seed >> 16) % sides
    }
    const lines = (whole: string) => whole.replace(/\n+/g, '\n').trim()
    const pick = <T>(from: readonly T[]): T => from[roll(from.length)] as T
    for (let round = 0; round < 300; round++) {
      const parts = Array.from({ length: roll(4) }, () => pick(PARTS))
      const unique = [...new Set([...parts, pick(LAST)])]
      const text = `Text[^k] first.\n\n${unique.join('\n\n')}${pick(['', '\n', '\n\n'])}`
      const note = open(text)
      const told = () => JSON.stringify({ round, text, now: note.doc() })
      note.ask('k')
      let first = 'first'
      let words = ''
      let isTouched = false // by the other program
      for (let step = 0; step <= roll(4); step++) {
        words = pick(WORDS)
        note.write(words)
        const found = allFootnotes(note.view.state)?.texts.get('k')
        expect(found, told()).toBeDefined()
        expect(wordsOf(note.view.state, 'k'), told()).toBe(words)
        // What is left without the footnote is what there was.
        const { from = 0, to = 0 } = found ?? {}
        const rest = note.doc().slice(0, from) + note.doc().slice(to)
        expect(rest.replace(/\n+/g, '\n').trim(), told()).toBe(
          text.replace('first', first).replace(/\n+/g, '\n').trim()
        )
        if (roll(3) === 0) {
          const next = `now${step}`
          note.outside(whole => whole.replace(first, next))
          first = next
          expect(note.field().value, told()).toBe(words)
        }
        if (roll(4) === 0) {
          const line = words.split('\n')[0] ?? ''
          note.outside(whole => whole.replace(`: ${line}`, `: ${line} out`))
          words = words.replace(line, `${line} out`)
          isTouched = true
          expect(note.field().value, told()).toBe(words)
        }
      }
      const before = text.replace('first', first)
      switch (roll(3)) {
        case 0: // all of it is one step
          note.press(pick(['Enter', 'Escape']))
          note.undo()
          await Promise.resolve()
          if (isTouched) {
            // The other's words are still a footnote, not in the text above.
            expect(wordsOf(note.view.state, 'k'), told()).toContain('out')
            const { from = 0, to = 0 } =
              allFootnotes(note.view.state)?.texts.get('k') ?? {}
            const rest = note.doc().slice(0, from) + note.doc().slice(to)
            expect(lines(rest), told()).toBe(lines(before))
          } else expect(note.doc(), told()).toBe(before)
          break
        case 1:
          note.write('')
          expect(note.doc(), told()).toBe(before)
          note.leave()
          break
        default: {
          note.leave()
          deleteTexts(note.view, ['k'])
          expect(lines(note.doc()), told()).toBe(lines(before))
        }
      }
      note.view.destroy()
      document.body.replaceChildren()
    }
  }, 60_000)
})
