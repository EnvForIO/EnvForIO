import { invoke } from '@tauri-apps/api/core'
import { save } from '@tauri-apps/plugin-dialog'
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { openNote } from '../test-editor'
import { lastChoices } from './choices'
import { closePicture, useCodePicture } from './open'
import { PictureDialog } from './PictureDialog'

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }))
const write = vi.fn()
vi.mock('@tauri-apps/api/core', async original => ({
  ...(await original<object>()),
  invoke: vi.fn(),
}))
const saveImage = vi.mocked(invoke)

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  saveImage.mockResolvedValue(null)
  closePicture()
  write.mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { ...navigator, clipboard: { write } })
  vi.stubGlobal('ClipboardItem', vi.fn())
  // jsdom draws nothing.
  const pen = new Proxy(
    {},
    {
      get: (_, name) => () =>
        name === 'measureText' ? { width: 8 } : undefined,
      set: () => true,
    }
  )
  const canvas = HTMLCanvasElement.prototype
  vi.spyOn(canvas, 'getContext').mockReturnValue(pen as never)
  vi.spyOn(canvas, 'toBlob').mockImplementation(done => done(new Blob(['png'])))
  Blob.prototype.arrayBuffer ??= () => Promise.resolve(new ArrayBuffer(3))
})

const NOTE = 'Text\n\n```py\ndef f():\n    a = 1\n    return a\n```\n'

function ask(note: string, select?: [string, string]) {
  const { view } = openNote(note)
  if (select) {
    const text = view.state.doc.toString()
    const [from, to] = select
    const anchor = text.indexOf(from)
    view.dispatch({ selection: { anchor, head: text.indexOf(to) + to.length } })
  }
  render(<PictureDialog view={view} />)
  const button = [...view.dom.querySelectorAll('button')].find(
    b => b.textContent === 'Save as picture'
  )
  act(() => button?.click())
  return view
}

it('copies the picture and leaves the note as it is', async () => {
  const view = ask(NOTE)
  fireEvent.click(await screen.findByRole('button', { name: 'Copy picture' }))
  await screen.findByRole('button', { name: 'Copied' })
  expect(write).toHaveBeenCalledTimes(1)
  expect(view.state.doc.toString()).toBe(NOTE)
})

it('saves it where the dialog says, under its title', async () => {
  vi.mocked(save).mockResolvedValue('D:\\talk\\a.png')
  ask(NOTE)
  fireEvent.change(await screen.findByLabelText('Title'), {
    target: { value: 'src/train.py' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save as PNG' }))
  await waitFor(() => expect(saveImage).toHaveBeenCalled())
  expect(vi.mocked(save).mock.calls[0]?.[0]?.defaultPath).toBe(
    'src-train.py.png'
  )
  const [command, bytes, options] = saveImage.mock.calls[0] ?? []
  expect(command).toBe('save_image')
  expect(bytes).toBeInstanceOf(ArrayBuffer)
  expect(options).toEqual({ headers: { path: 'D%3A%5Ctalk%5Ca.png' } })
  await waitFor(() => expect(useCodePicture.getState().asked).toBeNull())
})

it('stays open when saving is called off', async () => {
  vi.mocked(save).mockResolvedValue(null)
  ask(NOTE)
  fireEvent.click(await screen.findByRole('button', { name: 'Save as PNG' }))
  await waitFor(() => expect(save).toHaveBeenCalled())
  expect(saveImage).not.toHaveBeenCalled()
  screen.getByRole('button', { name: 'Copy picture' })
})

it.each([
  ['a = 1', 'return a', 'Only 2 to 3'],
  ['a = 1', 'a = 1', 'Only line 2'],
  ['Text', 'def f():', 'Only line 1'],
])('takes the selected lines: %s to %s', async (from, to, label) => {
  ask(NOTE, [from, to])
  expect(await screen.findByRole('radio', { name: label })).toBeChecked()
})

it('takes all when only a word is selected', async () => {
  ask(NOTE, ['return', 'return'])
  await screen.findByRole('button', { name: 'Copy picture' })
  expect(screen.queryByRole('radio', { name: 'All' })).toBeNull()
})

it('says in the dialog what went wrong, and keeps the title', async () => {
  vi.mocked(save).mockResolvedValue('D:\\gone\\a.png')
  saveImage.mockRejectedValue(new Error('No such folder'))
  ask(NOTE)
  const title = await screen.findByLabelText('Title')
  fireEvent.change(title, { target: { value: 'train.py' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save as PNG' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No such folder')
  expect(title).toHaveValue('train.py')

  write.mockRejectedValue(new Error('Not now'))
  fireEvent.click(screen.getByRole('button', { name: 'Copy picture' }))
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent('Not copied: Not now')
  )
})

it('stays open when a message of the app is clicked', async () => {
  ask(NOTE)
  await screen.findByRole('button', { name: 'Copy picture' })
  const messages = document.createElement('ol')
  messages.dataset.sonnerToaster = ''
  document.body.append(messages)
  // Radix starts to listen a moment after it opened, and answers one later.
  const moment = () => act(() => new Promise(done => setTimeout(done, 20)))
  const press = async (at: Element | null) => {
    await moment()
    if (at) fireEvent.pointerDown(at)
    if (at) fireEvent.click(at)
    await moment()
  }
  await press(messages)
  expect(useCodePicture.getState().asked).not.toBeNull()
  await press(document.querySelector('[data-slot=dialog-overlay]'))
  expect(useCodePicture.getState().asked).toBeNull()
})

it('remembers what was chosen, and only that', async () => {
  ask(NOTE)
  fireEvent.click(await screen.findByRole('switch', { name: 'Line numbers' }))
  const { classList } = document.documentElement
  expect(lastChoices()).toMatchObject({ hasNumbers: true, isDark: false })
  classList.add('dark')
  expect(lastChoices()).toMatchObject({ hasNumbers: true, isDark: true })
  classList.remove('dark')

  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
  expect(lastChoices()).toMatchObject({ hasNumbers: true, isDark: true })
  expect(document.documentElement).not.toHaveClass('dark')
})

it('is not offered for a diagram', () => {
  ask('```mermaid\nflowchart LR\n  a --> b|\n```')
  expect(useCodePicture.getState().asked).toBeNull()
})

it('shows a prompt and the indents of code in a quote', () => {
  const { view } = openNote('> > a\n> ```py\n> >>> f(1)\n>     1\n> ```\n|')
  const drawn = [...view.dom.querySelectorAll('.cm-line')].map(line =>
    [...line.childNodes]
      .filter(node => (node as Element).className !== 'note-prefix')
      .map(node => node.textContent)
      .join('')
  )
  expect(drawn[0]).toBe('a')
  expect(drawn[2]).toBe('>>> f(1)')
  expect(drawn[3]).toBe('    1')
  const faded = view.dom.querySelectorAll('.cm-line:first-child .note-faded')
  expect(faded).toHaveLength(2)
})
