/** Footnotes as they are written, read, followed and deleted. */
import { acceptCompletion, startCompletion } from '@codemirror/autocomplete'
import { redo } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wholeTree } from '../markdown/reading'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { footnotesOf, keysOf, wordsOf } from './find'
import { linesOf, placeForText } from './place'

// jsdom has no layout: every place on the screen is the corner.
beforeEach(() => {
  vi.spyOn(EditorView.prototype, 'coordsAtPos').mockReturnValue(new DOMRect())
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  toast.dismiss()
  document.body.replaceChildren()
})

function open(text: string) {
  const note = openNote(text)
  ensureSyntaxTree(note.view.state, text.length, 5000)
  const { view } = note
  const doc = () => view.state.doc.toString()
  const all = (query: string) => [
    ...document.querySelectorAll<HTMLElement>(query),
  ]
  const click = (element: Element | undefined) => {
    for (const type of ['mousedown', 'click'])
      element?.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 })
      )
  }
  const field = () => document.querySelector('textarea')
  const write = (words: string) => {
    const element = field()
    if (!element) throw new Error('No field')
    element.value = words
    element.dispatchEvent(new InputEvent('input', { bubbles: true }))
  }
  const press = (key: string) =>
    field()?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    )
  return { ...note, doc, all, click, field, write, press }
}

/** Types `[^` and takes what is offered first. */
async function takeFirst(note: ReturnType<typeof open>, typed = '[^') {
  note.view.focus()
  note.type(typed)
  startCompletion(note.view)
  await vi.waitFor(() => expect(acceptCompletion(note.view)).toBe(true))
}
const offered = () =>
  [...document.querySelectorAll('.note-suggestions li')].map(
    option => option.textContent
  )

describe('the page', () => {
  it('shows the label as it is in the file, and the signs at the cursor', async () => {
    const note = open('|x\n\na[^1] b[^long-name]\n\n[^1]: one\n')
    expect(note.all('.note-foot').map(e => e.textContent)).toEqual([
      '1',
      'long-name',
    ])
    // Without a text: marked, and no other.
    expect(note.all('.note-foot-missing').map(e => e.textContent)).toEqual([
      'long-name',
    ])
    expect(note.all('.note-def').map(e => e.textContent)).toEqual([
      '1 oneBack to the text',
    ])
    note.view.focus()
    note.view.dispatch({ selection: { anchor: 4 } })
    await vi.waitFor(() =>
      expect(note.view.contentDOM.textContent).toContain('a[^1] b')
    )
  })

  it('says of a text without a mark that nothing leads there', () => {
    const note = open('|x\n\n[^1]: one\n[^2]:')
    expect(note.all('.note-def-lonely')).toHaveLength(2)
    expect(note.all('.note-def-back')).toHaveLength(0)
    expect(note.all('.note-def-none')).toHaveLength(1)
  })

  it('draws marks in a table, and one on the spot over two lines', () => {
    const note = open('|x\n\n| a | b |\n|---|---|\n| c[^1] | d |\n\ne^[f\ng] h')
    const [cell, said] = note.all('.note-foot')
    expect(cell?.closest('.note-cells-row')).not.toBeNull()
    expect(cell?.dataset['foot']).toBe('1')
    expect(said?.textContent).toBe('*')
    expect(note.view.contentDOM.textContent).toContain('e* h')
  })

  it('writes nothing by being shown', () => {
    const onChange = vi.fn()
    openNote('a[^1]\r\n\r\n[^1]:  one  \r\n', { onChange })
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('finding', () => {
  it('gives the words without the indent and the marks of a quote', () => {
    const { view } = open('[^1]: a\nb\n\n    c\n\n> [^2]: d\n>\n>     e\n\nf')
    expect(wordsOf(view.state, '1')).toBe('a\nb\n\nc')
    expect(wordsOf(view.state, '2')).toBe('d\n\ne')
    expect(keysOf(view.state)).toEqual(['1', '2'])
  })

  it('takes none in code or formulas', () => {
    const { view } = open('`[^a]` $x^2[^b]$\n\n```\n[^c]: d\n^[e]\n```')
    const { marks, texts, inline } = footnotesOf(view.state)
    expect([marks.length, texts.size, inline.length]).toEqual([0, 0, 0])
  })
})

describe('where a text goes', () => {
  const put = (text: string) => {
    const { state } = open(text).view
    const { at, before, after } = placeForText(state, wholeTree(state))
    return `${text.slice(0, at)}${before}[^9]: new${after}${text.slice(at)}`
  }
  it('is the end of the note, or after the last one', () => {
    expect(put('a')).toBe('a\n\n[^9]: new')
    expect(put('a\n')).toBe('a\n\n[^9]: new\n')
    expect(put('a\n\n')).toBe('a\n\n[^9]: new\n')
    expect(put('a\n\n[^1]: b\n')).toBe('a\n\n[^1]: b\n[^9]: new\n')
    expect(put('[^1]: b\n\n    c\n\n# d')).toBe(
      '[^1]: b\n\n    c\n[^9]: new\n\n# d'
    )
    expect(put('[^1]: b\n\n[^2]: c')).toBe('[^1]: b\n\n[^2]: c\n\n[^9]: new')
  })
  it('is never in code that was left open', () => {
    expect(put('a\n\n```\nb')).toBe('a\n\n[^9]: new\n\n```\nb')
    expect(put('a\n\n$$\nb')).toBe('a\n\n[^9]: new\n\n$$\nb')
  })

  it('goes with its lines', () => {
    const without = (text: string) => {
      const { state } = open(text).view
      const found = footnotesOf(state).texts.get('1')
      if (!found) throw new Error('No footnote')
      const { from, to } = linesOf(state, found)
      return text.slice(0, from) + text.slice(to)
    }
    expect(without('a\n\n[^1]: b')).toBe('a')
    expect(without('a\n\n[^1]: b\n')).toBe('a\n')
    expect(without('a\n\n[^1]: b\n\n    c\n\nd')).toBe('a\n\nd')
    expect(without('a\n\n[^1]: b\n[^2]: c')).toBe('a\n\n[^2]: c')
    expect(without('a\n\n[^2]: b\n[^1]: c\n')).toBe('a\n\n[^2]: b\n')
    expect(without('[^1]: b')).toBe('')
  })
})

describe('writing one', () => {
  it('offers a new one, takes its words at once, and undoes both in one', async () => {
    const note = open('So|.\n')
    note.type(' it is')
    await takeFirst(note)
    expect(note.doc()).toBe('So it is[^1].\n')
    await vi.waitFor(() => expect(note.field()).not.toBeNull())
    note.write('Beca')
    note.write('Because.\nTwice.')
    expect(note.doc()).toBe('So it is[^1].\n\n[^1]: Because.\n    Twice.\n')
    note.press('Enter')
    expect(note.field()).toBeNull()
    expect(note.read()).toBe('So it is[^1]|.\n\n[^1]: Because.\n    Twice.\n')
    note.undo()
    expect(note.doc()).toBe('So it is[^.\n')
    redo(note.view)
    expect(note.doc()).toContain('[^1]: Because.')
  })

  it('keeps the words with Escape, and takes them back with undo', async () => {
    const note = open('a|')
    await takeFirst(note)
    await vi.waitFor(() => expect(note.field()).not.toBeNull())
    note.write('b')
    note.press('Escape')
    expect(note.doc()).toBe('a[^1]\n\n[^1]: b')
    note.undo()
    expect(note.doc()).toBe('a[^')
  })

  it('offers those there are, and the next number', async () => {
    const note = open('a[^3]|\n\n[^3]: three\n[^x]: ex')
    note.view.focus()
    note.type(' [^')
    startCompletion(note.view)
    await vi.waitFor(() => expect(offered()).toHaveLength(3))
    expect(offered()).toEqual(['New footnote[^4]', 'three[^3]', 'ex[^x]'])
  })

  it('takes the one whose label was typed whole', async () => {
    const note = open('a|\n\n[^1]: one\n')
    await takeFirst(note, '[^1')
    expect(note.doc()).toBe('a[^1]\n\n[^1]: one\n')
    expect(note.field()).toBeNull()
  })

  it('offers nothing in code and in a formula', () => {
    for (const text of ['`|`', '$x|$', '```\n|\n```']) {
      const note = open(text)
      note.type('[^')
      startCompletion(note.view)
      expect(offered()).toEqual([])
    }
  })

  it('asks for the words of a mark without them', () => {
    const note = open('|x\n\na[^k]\n\n[^k]:\n')
    note.click(note.all('.note-foot')[0])
    note.write('now')
    note.press('Enter')
    expect(note.doc()).toBe('x\n\na[^k]\n\n[^k]: now\n')
    note.undo()
    expect(note.doc()).toBe('x\n\na[^k]\n\n[^k]:\n')
  })

  it('keeps what is typed when the note changes elsewhere meanwhile', () => {
    const note = open('|x\n\na[^k]\n')
    note.click(note.all('.note-foot')[0])
    note.write('one')
    const now = note.doc()
    applyOutside(note.view, { id: 1, from: now, text: `Top\n\n${now}` })
    note.write('one two')
    expect(note.doc()).toBe('Top\n\nx\n\na[^k]\n\n[^k]: one two\n')
  })
})

describe('there and back', () => {
  it('goes to the text and back to the mark it came from', () => {
    const note = open('|x\n\na[^1] b[^1]\n\n[^1]: one\n')
    note.click(note.all('.note-foot')[1])
    expect(note.all('.note-lit').map(e => e.textContent)).toEqual(['one'])
    expect(note.read()).toContain('|x') // the cursor stays
    note.click(note.all('.note-def-back')[0])
    const lit = note.all('.note-lit')
    expect(lit).toHaveLength(1)
    expect(lit[0]?.closest('.cm-line')?.textContent).toBe('a1 b1')
    expect(note.view.posAtDOM(lit[0] as Node)).toBeGreaterThan(9)
  })

  it('goes there from a cell, and leaves the cell as it is', () => {
    const note = open('|x\n\n| a |\n|---|\n| c[^1] |\n\n[^1]: one\n')
    note.click(note.all('.note-cells-row .note-foot')[0])
    expect(note.all('.note-lit').map(e => e.textContent)).toEqual(['one'])
    expect(note.all('.note-cells .note-foot')).toHaveLength(1)
  })
})

describe('deleting the last mark', () => {
  const words = () => toast.getToasts().map(t => ('title' in t ? t.title : ''))

  it('offers to delete the text, and undo brings back either', () => {
    vi.useFakeTimers()
    const note = open('a[^1]|\n\n[^1]: one\n')
    note.view.dispatch({ changes: { from: 1, to: 5 }, userEvent: 'delete' })
    expect(words()).toEqual([])
    vi.advanceTimersByTime(1500)
    expect(words()).toEqual([
      'Nothing in the text leads to footnote 1 any more',
    ])
    expect(note.doc()).toContain('[^1]: one') // never by itself
    const [message] = toast.getToasts()
    const action = message && 'action' in message ? message.action : null
    if (action && typeof action === 'object' && 'onClick' in action)
      action.onClick({} as never)
    expect(note.doc()).toBe('a\n')
    note.undo()
    expect(note.doc()).toBe('a\n\n[^1]: one\n')
    note.undo()
    expect(note.doc()).toBe('a[^1]\n\n[^1]: one\n')
  })

  it('says nothing while another mark is there, or it is put back', () => {
    vi.useFakeTimers()
    const note = open('a[^1] b[^1]\n\n[^1]: one\n')
    note.view.dispatch({ changes: { from: 1, to: 5 }, userEvent: 'delete' })
    vi.advanceTimersByTime(1500)
    note.view.dispatch({ changes: { from: 3, to: 7 }, userEvent: 'delete' })
    note.undo()
    vi.advanceTimersByTime(1500)
    expect(words()).toEqual([])
  })

  it('says nothing of a change made in another program', () => {
    vi.useFakeTimers()
    const note = open('a[^1]\n\n[^1]: one\n')
    const from = note.doc()
    applyOutside(note.view, { id: 1, from, text: 'a\n\n[^1]: one\n' })
    vi.advanceTimersByTime(1500)
    expect(words()).toEqual([])
  })
})
