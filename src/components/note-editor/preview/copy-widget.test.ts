import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { afterEach, expect, it, vi } from 'vitest'
import { openNote } from '../test-editor'

vi.mock('@tauri-apps/plugin-clipboard-manager', () => ({
  writeText: vi.fn().mockResolvedValue(undefined),
}))
afterEach(() => document.body.replaceChildren())

it.each([
  [
    '```py\nfor x in y:\n    print(x)\n\n```\nafter|',
    'for x in y:\n    print(x)\n',
  ],
  ['> ```\n> a\n> b\n> ```\n|', 'a\nb'],
])('copies the code of a block without its fences', async (note, code) => {
  openNote(note)
  const button = document.querySelector<HTMLElement>('.note-copy')
  button?.click()
  expect(writeText).toHaveBeenLastCalledWith(code)
  await vi.waitFor(() => expect(button).toHaveTextContent('Copied'))
})
