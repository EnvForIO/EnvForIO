/**
 * Somebody writes in the rows while another program writes in the same lines,
 * at random. Whatever one of the two wrote is in the note, or a message has it;
 * the text below stays, and the keys always go somewhere.
 */
import { redo, undo } from '@codemirror/commands'
import { act, cleanup, createEvent, fireEvent } from '@testing-library/react'
import { toast } from 'sonner'
import { expect, it, vi } from 'vitest'
import { render } from '@/test/test-utils'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { PropertyRows } from './PropertyRows'
import { propertiesOf } from './read'
import { boxOf } from './state'

vi.mock('sonner', () => ({ toast: vi.fn() }))

const ROUNDS = Number(import.meta.env['VITE_ROUNDS'] ?? 40)
const TOP = `---
# mine
status: draft # x
tags: [a, b]
due:
who:
  - Li
  - Bo # y
up: "[[Note]]"
---
`
const BODY = 'Text #tag\n\n---\n\nend'

function random(seed: number) {
  let state = seed
  return (n: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    return (state >>> 8) % n
  }
}

async function round(seed: number): Promise<void> {
  const next = random(seed)
  const toasts = vi.mocked(toast)
  toasts.mockClear()
  const { view } = openNote(TOP + BODY, {
    properties: { inUse: () => Promise.resolve([]) },
    tagsInUse: () => Promise.resolve([]),
  })
  render(<PropertyRows view={view} />)
  const doc = () => view.state.doc.toString()
  const mine = new Set<string>()
  const theirs = new Set<string>()
  const log: string[] = []
  let count = 0
  let changes = 0
  const settle = () => act(() => new Promise(resolve => setTimeout(resolve)))

  const type = (text: string) => {
    const field = document.activeElement
    if (!(field instanceof HTMLTextAreaElement)) return false
    const { value, selectionStart: from, selectionEnd: to } = field
    const now = value.slice(0, from) + text + value.slice(to)
    const event = createEvent.input(field, { target: { value: now } })
    field.setSelectionRange(from + text.length, from + text.length)
    fireEvent(field, event)
    return true
  }
  const outside = () => {
    changes++
    const word = `o${++count}x`
    const text = doc()
    const top = propertiesOf(view.state.doc)
    const lines = text.slice(0, top?.to ?? 0).split('\n')
    const at = 1 + next(Math.max(1, lines.length - 2))
    const line = lines[at] ?? ''
    const how = next(7)
    if (how === 0) lines.splice(at, 1)
    else if (how === 1) lines.splice(at, 0, `p${count}: ${word}`)
    else if (how === 2 && /^\w+: \w/.test(line))
      lines[at] = line.replace(/: .*/, `: ${word}`)
    else if (how === 3 && /^\w+: \w/.test(line))
      lines[at] = line.replace(/: /, `: ${word} `)
    else if (how === 4 && line.includes(']') && !line.includes('[['))
      lines[at] = line.replace(/,? ?\]/, `, ${word}]`).replace('[, ', '[')
    else if (how === 5 && /^\w+: \w/.test(line))
      lines[at] = line.replace(/: (.*)/, `: [${word}]`)
    else if (how === 6 && lines.length > 4) {
      const [moved] = lines.splice(at, 1)
      lines.splice(1 + next(lines.length - 1), 0, moved ?? '')
    }
    const changed = lines.join('\n') + text.slice(top?.to ?? 0)
    // It takes out what it knows: that is gone by its will.
    for (const words of [theirs, mine])
      for (const other of words)
        if (!changed.includes(other)) words.delete(other)
    if (changed.includes(word)) theirs.add(word)
    log.push(`outside ${JSON.stringify(lines.join('\n'))}`)
    act(() => applyOutside(view, { id: ++count, from: text, text: changed }))
  }

  /** One step back or forth changes one property and no other line. */
  const back = () => {
    const top = propertiesOf(view.state.doc)
    const was = doc()
    const isUndo = next(3) > 0
    act(() => void (isUndo ? undo(view) : redo(view)))
    log.push(`${isUndo ? 'undo' : 'redo'} ${JSON.stringify(doc())}`)
    const now = propertiesOf(view.state.doc)
    const from = log.join('\n')
    expect(doc().endsWith(BODY), from).toBe(true)
    if (!top?.isSure) return
    expect(now?.isSure, `broken\n${was}\n${from}`).toBe(true)
    const rest = (all: typeof top, text: string, but?: string) =>
      all.properties
        .filter(p => p.name.text !== but)
        .map(p => text.slice(p.from, p.to))
    const names = [...top.properties, ...(now?.properties ?? [])]
    const isOne =
      was === doc() ||
      names.some(
        ({ name }) =>
          rest(top, was, name.text).join('\n') ===
          rest(now ?? top, doc(), name.text).join('\n')
      )
    expect(isOne, `more than one line\n${was}\n${from}`).toBe(true)
    for (const word of mine) if (!doc().includes(word)) mine.delete(word)
  }

  for (let step = 0; step < 14; step++) {
    for (let n = next(4); n > 1; n--) back()
    await settle()
    const fields = [...boxOf(view).querySelectorAll('textarea')]
    const field = fields[next(Math.max(1, fields.length))]
    if (!field || !propertiesOf(view.state.doc)?.isSure) break
    act(() => field.focus())
    field.setSelectionRange(field.value.length, field.value.length)
    const word = `m${++count}x`
    log.push(`type ${word} in ${field.getAttribute('aria-label') ?? ''}`)
    const isComposed = next(4) === 0
    let isTyped = true
    const before = changes
    if (isComposed) {
      fireEvent.compositionStart(field)
      const { value } = field
      fireEvent.input(field, {
        target: { value: `${value} ${word}` },
        isComposing: true,
      })
      if (next(2)) outside()
      if (document.activeElement === field) {
        fireEvent.compositionEnd(field)
      } else isTyped = false
    } else {
      for (const letter of ` ${word}`) {
        if (!isTyped) break
        if (next(6) === 0) {
          outside()
          await settle()
        }
        // In the text, or on a button: the word goes on elsewhere, or not.
        isTyped = type(letter) && isTyped
      }
    }
    const isIn = doc().includes(word) // then it is theirs to take out
    if (next(3) === 0) outside()
    await settle()
    const at = document.activeElement
    expect(at === null || at === document.body, log.join('\n')).toBe(false)
    if (next(2)) act(() => (at as HTMLElement).blur())
    else if (at instanceof HTMLTextAreaElement)
      fireEvent.keyDown(at, { key: 'Enter' })
    await settle()

    const told = toasts.mock.calls.map(([, how]) => how?.description as string)
    const all = [doc(), ...told].join('\n')
    const from = log.join('\n') + '\n' + doc()
    for (const word of mine)
      expect(all, `lost ${word}\n${from}`).toContain(word)
    // Its line went elsewhere or was taken out in the middle of the word: the
    // beginning is there, or in a message, and the rest where one wrote on.
    if (isTyped && !isIn && !all.includes(word)) {
      expect(changes, `lost ${word}\n${from}`).toBeGreaterThan(before)
      const parts = [...word].map((_, i) => [word.slice(0, i), word.slice(i)])
      const isThere = parts.some(both => both.every(part => all.includes(part)))
      expect(isThere, `lost ${word}\n${from}`).toBe(true)
    } else if (doc().includes(word)) mine.add(word)
    for (const word of theirs)
      expect(all, `lost ${word}\n${from}`).toContain(word)
    expect(doc().endsWith(BODY), from).toBe(true)
  }
  cleanup()
  view.destroy()
}

it('loses no word of either', async () => {
  const first = Number(import.meta.env['VITE_SEED'] ?? 1)
  for (let seed = first; seed < first + ROUNDS; seed++) await round(seed)
}, 600_000)
