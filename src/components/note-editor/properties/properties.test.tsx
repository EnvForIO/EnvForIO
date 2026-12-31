import { undo } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { render } from '@/test/test-utils'
import { close, openWith } from '../find/actions'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import type { NoteEditorProps } from '../host'
import { PropertyRows } from './PropertyRows'
import { changeKind, editAsText, startAdding } from './change'
import { propertiesOf } from './read'
import { isShownAsText, showText, shownOf } from './state'

const inUse = () =>
  Promise.resolve([
    { name: 'status', kind: 'Text' as const, values: ['draft', 'done'] },
    { name: 'read', kind: 'Checkbox' as const, values: [] },
    { name: 'due', kind: 'Date' as const, values: [] },
  ])
const tagsInUse = () =>
  Promise.resolve([
    { name: 'method', count: 3 },
    { name: 'loss', count: 2 },
  ])

function open(text: string, props: Partial<NoteEditorProps> = {}) {
  const note = openNote(text, { properties: { inUse }, tagsInUse, ...props })
  render(<PropertyRows view={note.view} />)
  return { ...note, doc: () => note.view.state.doc.toString() }
}

const TOP = '---\n# mine\nstatus: draft # x\ntags: [a, b]\n---\n'

describe('the text below the rows', () => {
  it('is all that typing, Backspace and Ctrl+A reach', () => {
    const { view, type, press, doc } = open(`${TOP}Text`)
    // Above them, where a note is opened at first.
    view.dispatch({ selection: { anchor: 0 } })
    type('A ')
    expect(doc()).toBe(`${TOP}A Text`)
    view.dispatch({ selection: { anchor: TOP.length } })
    press('Backspace')
    expect(doc()).toBe(`${TOP}A Text`)
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } })
    view.dispatch(view.state.replaceSelection(''), { userEvent: 'delete' })
    expect(doc()).toBe(TOP)
  })

  it('gets a line of its own where there is none', () => {
    const { type, read } = open('---\na: b\n---')
    type('Text')
    expect(read()).toBe('---\na: b\n---\nText|')
  })

  it('changes nothing that an input method writes', () => {
    const { view, doc } = open('---\na: b\n---')
    const { contentDOM } = view
    act(() => {
      contentDOM.dispatchEvent(new CompositionEvent('compositionstart'))
    })
    expect(doc()).toBe('---\na: b\n---\n')
    const at = view.state.selection.main.head
    for (const word of ['n', 'ni', '你好']) {
      const { length } = view.state.doc
      const spec = {
        changes: { from: at, to: length, insert: word },
        selection: { anchor: at + word.length },
        userEvent: 'input.type.compose',
      }
      act(() => view.dispatch(spec))
    }
    expect(doc()).toBe('---\na: b\n---\n你好')
  })

  it('has no empty line after a word that was given up', async () => {
    const { view, doc } = open('---\na: b\n---')
    const say = (what: string) =>
      act(() => void view.contentDOM.dispatchEvent(new CompositionEvent(what)))
    say('compositionstart')
    say('compositionend')
    await waitFor(() => expect(doc()).toBe('---\na: b\n---'))
  })

  it('lets other programs and Undo change the rows', () => {
    const { view, doc } = open(`${TOP}Text`)
    act(() =>
      applyOutside(view, {
        id: 1,
        from: doc(),
        text: doc().replace('draft', 'done'),
      })
    )
    expect(screen.getByDisplayValue('done')).toBeInTheDocument()
  })

  it('has no Markdown above it', () => {
    const { view } = open(`${TOP}# Title`)
    const tree = ensureSyntaxTree(view.state, view.state.doc.length, 5000)
    const names: string[] = []
    tree?.iterate({ enter: ({ name }) => void names.push(name) })
    expect(names.slice(0, 3)).toEqual(['Document', 'Properties', 'ATXHeading1'])
  })

  it('is Markdown again when the dashes go, and none when they come', () => {
    const long = `a: ${'word '.repeat(60)}\n`
    const { view } = openNote(`---\n${long}${long.replace('a', 'b')}\n# T`)
    const top = () =>
      ensureSyntaxTree(view.state, view.state.doc.length, 5000)?.topNode
        .firstChild?.name
    expect(top()).toBe('HorizontalRule')
    const at = view.state.doc.length - 4
    view.dispatch({ changes: { from: at, insert: '---' } })
    expect(top()).toBe('Properties')
    view.dispatch({ changes: { from: at, to: at + 3 } })
    expect(top()).toBe('HorizontalRule')
  })
})

describe('rows or text', () => {
  it('is text where it cannot be read, and where one asks for it', () => {
    const { view } = open('---\na: b\nwhat\n---\nText|')
    expect(shownOf(view.state).top).toBeNull()
    const other = open(`${TOP}Text|`)
    expect(shownOf(other.view.state).top?.properties).toHaveLength(2)
    act(() => editAsText(other.view, 'status'))
    expect(isShownAsText(other.view.state)).toBe(true)
    other.type('!')
    expect(other.doc()).toContain('status: draft # x!')
    act(() => other.view.dispatch({ effects: showText.of(false) }))
    expect(isShownAsText(other.view.state)).toBe(false)
  })

  it('stays text while half a line makes it none for a moment', () => {
    const { view, type, doc } = open(`${TOP}Text|`)
    act(() => editAsText(view, 'status'))
    type('\nta')
    expect(doc()).toContain('\nta\n')
    type('sk: x')
    expect(propertiesOf(view.state.doc)?.isSure).toBe(true)
    expect(isShownAsText(view.state)).toBe(true)
    expect(shownOf(view.state).top).toBeNull()
  })

  it('is text while the search shows something in it', () => {
    const { view } = open(`${TOP}Text|`)
    act(() => openWith(view, 'mine'))
    expect(shownOf(view.state).top).toBeNull()
    act(() => close(view))
    expect(shownOf(view.state).top).not.toBeNull()
  })

  it('is as it was where the host has no rows', () => {
    const { view, type, read } = openNote('|---\na: b\n---\nText')
    expect(shownOf(view.state).top).toBeNull()
    type('x')
    expect(read()).toBe('x|---\na: b\n---\nText')
  })
})

it('makes a check box of an empty list', () => {
  const { view, doc } = open('---\na: [] # x\n---\n')
  act(() => changeKind(view, 'a', 'checkbox'))
  expect(doc()).toBe('---\na: false # x\n---\n')
})

describe('the rows', () => {
  it('writes each letter at once, and Escape brings back what was there', async () => {
    const user = userEvent.setup()
    const { doc, view } = open(`${TOP}Text`)
    const field = screen.getByRole('combobox', { name: 'status' })
    await user.click(field)
    await user.clear(field)
    await user.type(field, 'to: do')
    expect(doc()).toBe(`${TOP.replace('draft', '"to: do"')}Text`)
    await user.type(field, '{Escape}')
    expect(doc()).toBe(`${TOP}Text`)
    act(() => void undo(view))
  })

  it('stays a text field while the value looks like something else', async () => {
    const user = userEvent.setup()
    const { doc } = open('---\nyear: x\n---\nText')
    const field = screen.getByRole('combobox', { name: 'year' })
    await user.clear(field)
    await user.type(field, '2026-12-31')
    expect(field).toHaveFocus()
    expect(doc()).toBe('---\nyear: 2026-12-31\n---\nText')
    act(() => field.blur())
    expect(screen.queryByRole('combobox', { name: 'year' })).toBeNull()
    expect(screen.getByText('Dec 31, 2026')).toBeInTheDocument()
  })

  it('takes back with Ctrl+Z what was typed in it', async () => {
    const user = userEvent.setup()
    const { doc } = open(`${TOP}Text`)
    const field = screen.getByRole('combobox', { name: 'status' })
    await user.type(field, 's')
    expect(doc()).toContain('status: drafts # x')
    await user.type(field, '{Control>}z{/Control}')
    expect(doc()).toBe(`${TOP}Text`)
    expect(field).toHaveValue('draft')
  })

  it('adds a tag at Enter, a comma or a space, and none twice', async () => {
    const user = userEvent.setup()
    const { doc } = open(`${TOP}Text`)
    const field = screen.getByRole('combobox', { name: 'Add to tags' })
    await user.type(field, 'met')
    expect(doc()).toContain('tags: [a, b, met]')
    await user.click(await screen.findByRole('option', { name: /method/ }))
    expect(doc()).toContain('tags: [a, b, method]')
    await user.type(field, '#new,B other ')
    expect(doc()).toContain('tags: [a, b, method, new, other]')
    await user.click(screen.getByRole('button', { name: 'Remove b' }))
    expect(doc()).toContain('tags: [a, method, new, other]')
    await user.type(field, '{Backspace}')
    expect(doc()).toContain('tags: [a, method, new]')
  })

  it('forgets a tag that was given up with Escape', async () => {
    const user = userEvent.setup()
    const { doc } = open(`${TOP}Text`)
    const field = screen.getByRole('combobox', { name: 'Add to tags' })
    await user.type(field, 'x{Escape}')
    expect(field).not.toHaveFocus()
    expect(doc()).toBe(`${TOP}Text`)
  })

  it('ticks a box and shows the notes of a tag', async () => {
    const user = userEvent.setup()
    const openTag = vi.fn()
    const { doc } = open('---\nok: False\ntags: [a]\n---\n', { openTag })
    await user.click(screen.getByRole('checkbox', { name: 'ok' }))
    expect(doc()).toContain('ok: True')
    await user.click(screen.getByRole('button', { name: '#a' }))
    expect(openTag).toHaveBeenCalledWith('a')
  })

  it('goes on writing while another program changes the other lines', async () => {
    const user = userEvent.setup()
    const { doc, view } = open('---\na: b\nc: d\n---\nText')
    const field = screen.getByRole('combobox', { name: 'a' })
    await user.type(field, 'x')
    act(() =>
      applyOutside(view, {
        id: 2,
        from: doc(),
        text: doc().replace('c: d\n', ''),
      })
    )
    await user.type(field, 'z')
    expect(doc()).toBe('---\na: bxz\n---\nText')
  })

  it('opens a link, and edits it by the pencil', async () => {
    const user = userEvent.setup()
    const openLink = vi.fn()
    const { doc } = open('---\nup: "[[A/Plan#Loss]]"\n---\n', { openLink })
    await user.click(screen.getByRole('button', { name: 'A/Plan › Loss' }))
    expect(openLink).toHaveBeenCalledWith('A/Plan#Loss', expect.anything())
    await user.click(screen.getByRole('button', { name: 'Edit up' }))
    const field = await screen.findByRole('combobox', { name: 'up' })
    await waitFor(() => expect(field).toHaveFocus())
    await user.type(field, '!')
    expect(doc()).toContain('up: "[[A/Plan#Loss]]!"')
  })

  it('shows what it cannot read as it stands', () => {
    open('---\nmap:\n  a: 1\nok: b\n---\n')
    expect(screen.getByText('a: 1')).toBeInTheDocument()
    expect(screen.getByDisplayValue('b')).toBeInTheDocument()
  })
})

describe('a new property', () => {
  it('begins with three dashes in the first line', async () => {
    const user = userEvent.setup()
    const { doc, type } = open('|')
    act(() => type('---'))
    const field = await screen.findByRole('combobox', {
      name: 'Name of the property',
    })
    await waitFor(() => expect(field).toHaveFocus())
    await user.type(field, 'status:{Enter}')
    expect(doc()).toBe('---\nstatus:\n---\n')
    const value = await screen.findByRole('combobox', { name: 'status' })
    await waitFor(() => expect(value).toHaveFocus())
    await user.type(value, 'dr')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(doc()).toBe('---\nstatus: draft\n---\n')
  })

  it('leaves the dashes when one does not want any', async () => {
    const user = userEvent.setup()
    const { doc, type, view } = open('|\nText')
    act(() => type('---'))
    const field = await screen.findByRole('combobox')
    await waitFor(() => expect(field).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(doc()).toBe('---\nText')
    expect(shownOf(view.state).isAdding).toBe(false)
  })

  it('is of the kind it has elsewhere', async () => {
    const user = userEvent.setup()
    const { doc, view } = open('Text')
    act(() => startAdding(view))
    const field = await screen.findByRole('combobox')
    await waitFor(() => expect(field).toHaveFocus())
    await user.type(field, 'read{Enter}')
    expect(doc()).toBe('---\nread: false\n---\nText')
    expect(await screen.findByRole('checkbox')).toBeInTheDocument()
  })

  it('leads to the one there is, whatever its capitals', async () => {
    const user = userEvent.setup()
    const { doc, view } = open(`${TOP}Text`)
    act(() => startAdding(view))
    const field = await screen.findByRole('combobox', {
      name: 'Name of the property',
    })
    await waitFor(() => expect(field).toHaveFocus())
    await user.type(field, 'Status{Enter}')
    expect(doc()).toBe(`${TOP}Text`)
    const value = screen.getByRole('combobox', { name: 'status' })
    await waitFor(() => expect(value).toHaveFocus())
  })

  it('is made when one goes elsewhere with a name typed', async () => {
    const user = userEvent.setup()
    const { doc, view } = open('Text')
    act(() => startAdding(view))
    const field = await screen.findByRole('combobox')
    await waitFor(() => expect(field).toHaveFocus())
    await user.type(field, 'due')
    vi.spyOn(document, 'hasFocus').mockReturnValueOnce(true)
    act(() => field.blur())
    expect(doc()).toBe('---\ndue:\n---\nText')
  })
})
