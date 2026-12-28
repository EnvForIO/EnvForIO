import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { TagField, type TagOption } from './TagField'

const TAGS = [
  { id: 1, name: 'Vision' },
  { id: 2, name: 'subnet' },
  { id: 3, name: 'theory' },
]

function Idea({
  onCreate = () => Promise.resolve(9),
}: {
  onCreate?: (name: string) => Promise<number>
}) {
  const [ids, setIds] = useState([3])
  const [options, setOptions] = useState<TagOption[]>(TAGS)
  return (
    <>
      <TagField
        value={ids.flatMap(id => options.find(o => o.id === id) ?? [])}
        options={options}
        onChange={setIds}
        onCreate={async name => {
          const id = await onCreate(name)
          setOptions(now => [...now, { id, name }])
          return id
        }}
      />
      <output>{ids.join()}</output>
    </>
  )
}

const open = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Add tag' }))
  return screen.getByRole('combobox')
}
const type = (value: string) =>
  fireEvent.change(screen.getByRole('combobox'), { target: { value } })
const key = (name: string, more = {}) =>
  act(async () => {
    fireEvent.keyDown(screen.getByRole('combobox'), { key: name, ...more })
  })
const rows = () => screen.queryAllByRole('option').map(o => o.textContent)
const lit = () => screen.queryByRole('option', { selected: true })
const chosen = () => screen.getByRole('status').textContent

it('lists its own tags first, and lights none until something is typed', async () => {
  render(<Idea />)
  const field = open()
  expect(rows()[0]).toContain('#theory')
  expect(lit()).toBeNull()
  await key('Enter')
  expect(chosen()).toBe('3')
  type('vi')
  expect(lit()).toHaveTextContent('#Vision')
  await key('Enter')
  expect(chosen()).toBe('3,1')
  expect(field).toHaveValue('')
  // Still open, in the same order.
  expect(rows()[0]).toContain('#theory')
})

it('takes a name in another case as that tag, and creates only new ones', async () => {
  const onCreate = vi.fn().mockResolvedValue(9)
  render(<Idea onCreate={onCreate} />)
  open()
  type('#VISION ')
  expect(rows()).toEqual(['#Vision'])
  type('net')
  // "subnet" has it, but does not start with it: Enter makes a new one.
  expect(rows()).toEqual(['#subnet', 'Create #net'])
  expect(lit()).toHaveTextContent('Create #net')
  await key(',')
  expect(onCreate.mock.calls).toEqual([['net']])
  expect(chosen()).toBe('3,9')
})

it('keeps all of three quick choices, and takes the last back', async () => {
  render(<Idea />)
  open()
  for (const text of ['vis', 'sub', 'the']) {
    type(text)
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
  }
  expect(chosen()).toBe('1,2')
  await key('Backspace')
  expect(chosen()).toBe('1')
})

it('leaves an Enter to the input method, and Escape empties before it closes', async () => {
  render(<Idea />)
  open()
  type('vis')
  await key('Enter', { isComposing: true, keyCode: 229 })
  expect(chosen()).toBe('3')
  await key('Escape')
  expect(screen.getByRole('combobox')).toHaveValue('')
  await key('Escape')
  expect(screen.queryByRole('combobox')).toBeNull()
})

it('puts the name back when it could not be created', async () => {
  render(<Idea onCreate={() => Promise.reject(new Error('disk full'))} />)
  const field = open()
  type('new one')
  await key('Enter')
  expect(field).toHaveValue('new one')
  expect(field).toHaveAccessibleDescription('Disk full')
  expect(chosen()).toBe('3')
})
