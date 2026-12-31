import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@/test/test-utils'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { PropertyRows } from './PropertyRows'
import { addProperty, startAdding } from './change'
import { isShownAsText } from './state'

vi.mock('sonner', () => ({ toast: vi.fn() }))
beforeEach(() => void vi.mocked(toast).mockClear())

function open(text: string) {
  const note = openNote(text, {
    properties: {
      inUse: () =>
        Promise.resolve([{ name: 'status', kind: 'Text', values: ['draft'] }]),
    },
    tagsInUse: () => Promise.resolve([{ name: 'method', count: 3 }]),
    openTag: vi.fn(),
  })
  render(<PropertyRows view={note.view} />)
  const doc = () => note.view.state.doc.toString()
  let id = 0
  const outside = (from: string | RegExp, to: string) =>
    act(async () => {
      const change = { id: ++id, from: doc(), text: doc().replace(from, to) }
      applyOutside(note.view, change)
      await Promise.resolve()
    })
  return { ...note, doc, outside }
}
const field = (name: string) => screen.getByRole('combobox', { name })
const told = () => vi.mocked(toast).mock.calls.map(([title]) => title)
/** What the message offers to put back. */
const useIt = () => {
  const [, how] = vi.mocked(toast).mock.calls[0] ?? []
  const action = how?.action as unknown as { onClick: (event: Event) => void }
  act(() => action.onClick(new Event('click', { cancelable: true })))
}

describe('another program, while one writes in a row', () => {
  it('goes on with what it wrote, at the same letters', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nstatus: draft\n---\nText')
    await user.type(field('status'), ' x')
    await outside('draft x', 'my draft x, see mail')
    await user.keyboard('y')
    expect(doc()).toBe('---\nstatus: my draft xy, see mail\n---\nText')
    expect(toast).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(doc()).toContain('status: my draft x, see mail')
  })

  it('says so when the words one wrote are gone, and has them', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nstatus: draft\n---\nText')
    await user.type(field('status'), ' two')
    await outside('draft two', 'reviewed by Bob')
    expect(told()).toEqual(['Another program changed "status" meanwhile'])
    expect(field('status')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(doc()).toContain('status: reviewed by Bob')
    useIt()
    expect(doc()).toContain('status: draft two')
  })

  it('keeps the row of a property it took out', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nstatus: draft\nb: 1\n---\nText')
    await user.type(field('status'), ' two')
    await outside('status: draft two\n', '')
    expect(field('status')).toHaveFocus()
    expect(field('status')).toHaveValue('draft two')
    await user.tab()
    expect(doc()).toBe('---\nb: 1\n---\nText')
    expect(told()).toEqual(['Another program removed "status" meanwhile'])
    expect(screen.queryByRole('combobox', { name: 'status' })).toBeNull()
  })

  it('brings it back for one who goes on writing', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nstatus: draft\nb: 1\n---\nText')
    await user.type(field('status'), ' two')
    await outside('status: draft two\n', '')
    await user.keyboard('!')
    expect(doc()).toBe('---\nb: 1\nstatus: draft two!\n---\nText')
    expect(field('status')).toHaveFocus()
  })

  it('leads to where the value is when it is no text any more', async () => {
    const user = userEvent.setup()
    const list = open('---\nstatus: draft\n---\nText')
    await user.type(field('status'), ' two')
    await list.outside('draft two', '[a, b]')
    expect(field('Add to status')).toHaveFocus()
    expect(told()).toEqual(['Another program changed "status" meanwhile'])

    for (const value of ['|\n  long', 'draft\nother: twice']) {
      const { view, doc, outside } = open('---\nother: draft\n---\nText')
      await user.type(field('other'), ' two')
      await outside('draft two', value)
      expect(isShownAsText(view.state)).toBe(true)
      expect(document.activeElement).toBe(view.contentDOM)
      const { head } = view.state.selection.main
      expect(doc().slice(0, head)).toMatch(/(?:long|draft)$/)
    }
  })

  it('keeps the cursor when the lines are in another order', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\na: x\nb: y\nc: z\n---\nText')
    await user.type(field('a'), '1')
    await outside('a: x1\nb: y\nc: z', 'c: z\nb: y\na: x1')
    expect(field('a')).toHaveFocus()
    await user.keyboard('2')
    expect(doc()).toContain('c: z\nb: y\na: x12')
  })

  it('leaves the tag being typed beside its own', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\ntags: [a]\n---\nText')
    await user.type(field('Add to tags'), 'lo')
    await outside('[a, lo]', '[a, lo, bob]')
    await user.keyboard('ss')
    expect(doc()).toContain('tags: [a, loss, bob]')
    await outside('loss, bob', 'bob')
    await user.keyboard('x')
    expect(doc()).toContain('tags: [a, bob, lossx]')
    await outside(', lossx', '')
    await user.tab()
    expect(doc()).toContain('tags: [a, bob]')
    expect(told()).toEqual(['Another program changed "tags" meanwhile'])
    useIt()
    expect(doc()).toContain('tags: [a, bob, lossx]')
  })

  it('does not take a tag of others for the one given up', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\ntags: [a, b]\n---\nText')
    await user.type(field('Add to tags'), 'a')
    await outside('[a, b, a]', '[a, b]')
    await user.keyboard('{Escape}')
    expect(doc()).toContain('tags: [a, b]')
  })

  it('renames nothing that is gone, and no two to one name', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nstatus: x\nb: 1\n---\nText')
    const rename = async (name: string) => {
      await user.click(screen.getByRole('button', { name }))
      await user.click(screen.getByRole('menuitem', { name: /Rename/ }))
    }
    await rename('status')
    await user.keyboard('B{Enter}')
    expect(doc()).toContain('status: x')
    expect(told()).toEqual(['There is already a property "B"'])
    await rename('status')
    await user.keyboard('other{Escape}')
    expect(doc()).toContain('status: x')
    await waitFor(() => expect(field('status')).toHaveFocus())
    await rename('status')
    await user.keyboard('fresh')
    await outside('status: x\n', '')
    await user.keyboard('{Enter}')
    expect(doc()).toBe('---\nb: 1\n---\nText')
    expect(told()).toContain('Another program removed "status" meanwhile')
  })

  it('makes the new one above what does not read as properties any more', async () => {
    const user = userEvent.setup()
    const { view, doc, outside } = open('---\na: 1\n---\nText')
    act(() => startAdding(view))
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: 'Name of the property' })
      ).toHaveFocus()
    )
    await user.keyboard('due')
    await outside('a: 1', 'a: 1\nwhat')
    await user.keyboard('{Enter}')
    expect(doc()).toBe('---\ndue:\n---\n---\na: 1\nwhat\n---\nText')
  })
})

it('closes a field only when the click that leaves it is over', async () => {
  const user = userEvent.setup()
  open('---\ntags: [a]\nok: true\n---\nText')
  await user.click(field('Add to tags'))
  await user.keyboard('zz')
  const box = screen.getByRole('checkbox', { name: 'ok' })
  await user.pointer({ target: box, keys: '[MouseLeft>]' })
  expect(field('Add to tags')).toHaveValue('zz')
  await user.pointer({ keys: '[/MouseLeft]' })
  await waitFor(() => expect(field('Add to tags')).toHaveValue(''))
  expect(screen.getByRole('button', { name: '#zz' })).toBeInTheDocument()
  expect(box).not.toBeChecked()
})

describe('Undo after another program', () => {
  it('takes no letter of theirs that is one of its own by chance', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nn: a\n---\nText')
    await user.type(field('n'), ' m1x')
    await outside('a m1x', 'a m1x, Bob')
    await user.keyboard('{End}x')
    await outside('a m1x, Bobx', 'o2x')
    await user.keyboard('{Control>}z{/Control}')
    expect(doc()).toBe('---\nn: o2x\n---\nText')
  })

  it('goes forth again to what it has taken out beside theirs', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nn: a\n---\nText')
    await user.type(field('n'), ' mine')
    await outside('a mine', 'a mine, Bob')
    await user.keyboard('{Control>}z{/Control}')
    expect(doc()).toBe('---\nn: a, Bob\n---\nText')
    await user.keyboard('{Control>}y{/Control}')
    expect(doc()).toBe('---\nn: a mine, Bob\n---\nText')
    await user.keyboard('{Control>}zyzyz{/Control}')
    expect(doc()).toBe('---\nn: a, Bob\n---\nText')
  })

  it('leaves a line alone that has come to the old place', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nn: 5\nok: true\nb: x\n---\nText')
    await user.type(field('n'), '{Backspace}7')
    await outside('n: 7\nok: true', 'ok: true\nn: 7')
    const before = doc()
    await user.keyboard('{Control>}z{/Control}')
    expect(doc()).toBe(before)
  })

  it('takes only its own letters out of what is there now', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\nvenue: ICML 2027\n---\nText')
    await user.type(field('venue'), ' x')
    await outside('ICML 2027 x', 'moved, says Bob')
    await user.keyboard('y')
    await user.keyboard('{Control>}zz{/Control}')
    expect(doc()).toBe('---\nvenue: moved, says Bob\n---\nText')
  })

  it('goes back and forth where only other lines were changed', async () => {
    const user = userEvent.setup()
    const { doc, outside } = open('---\na: draft\nb: 1\n---\nText')
    await user.type(field('a'), '{Backspace}{Backspace}: x')
    expect(doc()).toContain('a: "dra: x"\n')
    await outside('b: 1', 'b: 2')
    await user.keyboard('{Control>}zzz{/Control}')
    expect(doc()).toBe('---\na: draft\nb: 2\n---\nText')
    await user.keyboard('{Control>}yyy{/Control}')
    expect(doc()).toBe('---\na: "dra: x"\nb: 2\n---\nText')
  })

  it('does not take the dashes from what others have added', async () => {
    const { view, doc, outside, undo } = open('Text')
    act(() => void addProperty(view, 'mine'))
    await outside('mine:\n', 'mine:\nother: 1\n')
    act(() => void undo())
    expect(doc()).toBe('---\nmine:\nother: 1\n---\nText')
  })
})

it('says so when a list being added to becomes something else', async () => {
  const user = userEvent.setup()
  for (const value of ['by Bob', '|\n  by Bob', '\n  k: Bob']) {
    vi.mocked(toast).mockClear()
    const { outside } = open('---\nwho: [a]\n---\nText')
    await user.type(
      screen.getAllByRole('combobox', { name: 'Add to who' }).at(-1) as Element,
      'mine'
    )
    await outside('[a, mine]', value)
    expect(told()).toEqual(['Another program changed "who" meanwhile'])
  }
})

describe('keys', () => {
  it('go from row to row past an empty field, and pick nothing unasked', async () => {
    const user = userEvent.setup()
    const { doc } = open('---\na: x\nstatus:\nc: y\n---\nText')
    await user.click(field('a'))
    await user.keyboard('{ArrowDown}')
    expect(field('status')).toHaveFocus()
    expect(screen.queryByRole('option')).toBeNull()
    await user.keyboard('{ArrowDown}')
    expect(field('c')).toHaveFocus()
    await user.keyboard('{ArrowUp}d')
    await screen.findByRole('option')
    await user.tab()
    expect(doc()).toContain('status: d\n')
    await user.click(field('status'))
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}{Enter}')
    expect(doc()).toContain('status: draft\n')
  })

  it('come back to the name after its menu was left', async () => {
    const user = userEvent.setup()
    open('---\na: x\n---\nText')
    await user.click(screen.getByRole('button', { name: 'a' }))
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'a' })).toHaveFocus()
    )
  })
})
