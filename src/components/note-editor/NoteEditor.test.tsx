import { undo } from '@codemirror/commands'
import { EditorView } from '@codemirror/view'
import { screen } from '@testing-library/react'
import { act } from 'react'
import { beforeAll, expect, it, vi } from 'vitest'
import { render } from '@/test/test-utils'
import type { NoteEditorProps } from './host'
import { NoteEditor } from './NoteEditor'
import './test-parser'
import type * as Steady from './preview/steady'
import type * as Setup from './setup'

// A note that cannot be drawn, for whatever reason.
vi.mock('./preview/steady', async original => {
  const steady = await original<typeof Steady>()
  return {
    ...steady,
    keepCursorInPlace: (
      ...[transactions, view]: Parameters<typeof steady.keepCursorInPlace>
    ) => {
      if (transactions.at(-1)?.newDoc.toString().includes('BOOM'))
        throw new RangeError('no drawing')
      steady.keepCursorInPlace(transactions, view)
    },
  }
})
vi.mock('./setup', async original => {
  const setup = await original<typeof Setup>()
  return {
    ...setup,
    createState: (...given: Parameters<typeof setup.createState>) => {
      if (given[0].includes('CRASH')) throw new RangeError('no state')
      return setup.createState(...given)
    },
  }
})

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList

// Loading CodeMirror can take longer than a query waits.
beforeAll(async () => {
  await import('./Editor')
}, 30_000)

const props: Omit<NoteEditorProps, 'noteKey' | 'initialText'> = {
  onChange: vi.fn(),
  suggestLinks: () => Promise.resolve([]),
  openLink: vi.fn(),
  saveImage: () => Promise.resolve(''),
  imageUrl: path => path,
}

function viewOf(element: HTMLElement): EditorView {
  const view = EditorView.findFromDOM(element)
  if (!view) throw new Error('No editor there')
  return view
}

it('gives each note its own text and history', async () => {
  const { rerender } = render(
    <NoteEditor {...props} noteKey="a" initialText="First" />
  )
  const first = viewOf(await screen.findByRole('textbox', { name: 'Note' }))
  act(() => first.dispatch({ changes: { from: 0, insert: 'My ' } }))
  expect(props.onChange).toHaveBeenLastCalledWith('My First')

  // The page passing the saved text back in changes nothing.
  rerender(<NoteEditor {...props} noteKey="a" initialText="My First" />)
  expect(viewOf(screen.getByRole('textbox'))).toBe(first)

  rerender(<NoteEditor {...props} noteKey="b" initialText="Second" />)
  const second = viewOf(screen.getByRole('textbox'))
  expect(second.state.doc.toString()).toBe('Second')
  expect(undo(second)).toBe(false)
})

it('goes on after the words written last, or at the end without them', async () => {
  const text = 'Falls to zero.\n\nThe end.'
  const start = async (noteKey: string, startAfter: string) => {
    const given = { ...props, noteKey, startAfter, initialText: text }
    const { unmount } = render(<NoteEditor {...given} />)
    const view = viewOf(await screen.findByRole('textbox', { name: 'Note' }))
    const { head } = view.state.selection.main
    unmount()
    return head
  }
  expect(await start('c', 'Falls to')).toBe('Falls to'.length)
  // Also in a note seen before, whose last place is another.
  expect(await start('c', 'rewritten since')).toBe(text.length)
})

it('comes back to the last place only where it is asked to', async () => {
  const start = async (keepsPlace: boolean) => {
    const given = { ...props, noteKey: 'd', keepsPlace, initialText: 'Words' }
    const { unmount } = render(<NoteEditor {...given} />)
    const view = viewOf(await screen.findByRole('textbox', { name: 'Note' }))
    const { head } = view.state.selection.main
    const isFocused = view.hasFocus
    act(() => view.dispatch({ selection: { anchor: 3 } }))
    unmount()
    return { head, isFocused }
  }
  const afresh = { head: 0, isFocused: false }
  expect(await start(false)).toEqual(afresh)
  expect(await start(false)).toEqual(afresh) // the notes of another paper
  await start(true)
  expect((await start(true)).head).toBe(3)
})

it('shows the plain text of a note it cannot draw, and goes on with others', async () => {
  const quiet = vi.spyOn(console, 'error').mockReturnValue(undefined)
  const onReady = vi.fn()
  const { rerender } = render(
    <>
      <p>The tree</p>
      <NoteEditor
        {...props}
        noteKey="x"
        initialText="A CRASH"
        onReady={onReady}
      />
    </>
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot be shown')
  expect(screen.getByRole('textbox')).toHaveValue('A CRASH')
  expect(screen.getByText('The tree')).toBeVisible()
  expect(onReady).toHaveBeenCalled()

  rerender(
    <>
      <p>The tree</p>
      <NoteEditor {...props} noteKey="y" initialText="Fine" />
    </>
  )
  const view = viewOf(await screen.findByRole('textbox', { name: 'Note' }))
  // While one types: the last word is not lost.
  act(() => view.dispatch({ changes: { from: 4, insert: ' BOOM' } }))
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.getByRole('textbox')).toHaveValue('Fine BOOM')
  expect(props.onChange).toHaveBeenLastCalledWith('Fine BOOM')
  quiet.mockRestore()
})
