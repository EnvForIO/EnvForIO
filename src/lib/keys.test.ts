import { afterEach, expect, it, vi } from 'vitest'
import { quietWhileComposing } from './keys'

quietWhileComposing()
afterEach(() => document.body.replaceChildren())

function press(target: Element, how: KeyboardEventInit) {
  const e = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...how,
  })
  target.dispatchEvent(e)
  return e
}

it.each([
  { key: 'Enter', isComposing: true },
  { key: 'Escape', isComposing: true },
  { key: 'ArrowDown', isComposing: true },
  { key: 'Process', keyCode: 229 },
  { key: 'Enter', keyCode: 229 }, // WebKit, after the composition
])('keeps a key of an input method from everyone: %j', how => {
  const input = document.body.appendChild(document.createElement('input'))
  const heard = vi.fn()
  input.addEventListener('keydown', heard)
  document.addEventListener('keydown', heard, true)
  // What the key does in the field itself is left alone.
  expect(press(input, how).defaultPrevented).toBe(false)
  expect(heard).not.toHaveBeenCalled()
  press(input, { key: 'Enter', keyCode: 13 })
  expect(heard).toHaveBeenCalledTimes(2)
  document.removeEventListener('keydown', heard, true)
})

it('lets the note editor see them, but nothing around it', () => {
  const editor = document.createElement('div')
  editor.className = 'cm-editor'
  const text = editor.appendChild(document.createElement('div'))
  document.body.append(editor)
  const [inside, around] = [vi.fn(), vi.fn()]
  text.addEventListener('keydown', inside)
  const everywhere = [document.body, document, window]
  for (const at of everywhere) at.addEventListener('keydown', around)
  press(text, { key: 'Enter', isComposing: true })
  press(text, { key: 'Enter', isComposing: true })
  expect(inside).toHaveBeenCalledTimes(2)
  expect(around).not.toHaveBeenCalled()
  press(text, { key: 'Enter' })
  expect(around).toHaveBeenCalledTimes(everywhere.length)
  for (const at of everywhere) at.removeEventListener('keydown', around)
})
