import { completionStatus, currentCompletions } from '@codemirror/autocomplete'
import { ensureSyntaxTree } from '@codemirror/language'
import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import cases from '../../../../src-tauri/src/domain/notes/tag_cases.json'
import { linkTarget } from '../preview/link-target'
import { openNote } from '../test-editor'
import { tagKey } from './syntax'

const IN_USE = [
  { name: 'method', count: 9 },
  { name: 'draft', count: 5 },
  { name: 'method/loss', count: 4 },
  { name: 'big-method', count: 3 },
  { name: 'Method-old', count: 1 },
]
const tagsInUse = () => Promise.resolve(IN_USE)

function tagsIn(text: string): string[] {
  const { view } = openNote(text)
  const { state } = view
  const found: string[] = []
  ensureSyntaxTree(state, state.doc.length, 5000)?.iterate({
    enter: ({ name, from, to, node }) => {
      if (name === 'Tag') found.push(state.sliceDoc(from + 1, to))
      return !linkTarget(node, (a, b) => state.sliceDoc(a, b))
    },
  })
  const keys = found.map(tagKey)
  return found.filter((_, i) => keys.indexOf(keys[i] ?? '') === i)
}

describe('tags', () => {
  it.each(cases as [string, string[]][])('of %s', (text, tags) => {
    expect(tagsIn(text)).toEqual(tags)
  })

  it('shows the notes with one on a click, and only where that is possible', () => {
    const openTag = vi.fn()
    const { view } = openNote('see #method/loss here\n\nend|', { openTag })
    const tag = view.dom.querySelector('.note-tag')
    tag?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(openTag).toHaveBeenCalledWith('method/loss')
    const plain = openNote('see #method').view
    expect(plain.dom.querySelector('.note-tag')).toBeNull()
  })
})

describe('offering tags', () => {
  const offered = (view: ReturnType<typeof openNote>['view']) =>
    currentCompletions(view.state).map(({ label }) => label)
  const rest = () => new Promise(resolve => setTimeout(resolve, 60))

  it('has the most used first, then those that have it elsewhere', async () => {
    const { view, type, press, read } = openNote('see |', { tagsInUse })
    type('#')
    await waitFor(() => expect(offered(view)).toHaveLength(5))
    type('Me')
    await waitFor(() =>
      expect(offered(view)).toEqual([
        '#method',
        '#method/loss',
        '#Method-old',
        '#big-method',
      ])
    )
    await new Promise(resolve => setTimeout(resolve, 100)) // before that a key is typing
    press('Enter')
    expect(read()).toBe('see #method|')
  })

  it.each([
    '#',
    '##',
    '# ',
    'see #12',
    'color #fff000',
    '[[Note #',
    'C#',
    '`#me',
    '{{#me',
  ])('keeps out of the way of %s', async text => {
    const { view, type } = openNote('|', { tagsInUse })
    type(text)
    await rest()
    expect(completionStatus(view.state)).not.toBe('active')
  })

  it('lets Enter be a new line behind a tag that is written out', async () => {
    const { view, type, press, read } = openNote('see |', { tagsInUse })
    type('#method')
    await waitFor(() => expect(completionStatus(view.state)).toBe('active'))
    await new Promise(resolve => setTimeout(resolve, 100))
    press('Enter')
    expect(read()).toBe('see #method\n|')
  })
})
