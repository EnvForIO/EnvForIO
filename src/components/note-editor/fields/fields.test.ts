import { currentCompletions, startCompletion } from '@codemirror/autocomplete'
import { afterEach, expect, it, vi } from 'vitest'
import { openNote } from '../test-editor'
import { isField, likeField } from './names'

const fields = [
  { name: 'title', about: 'The name' },
  { name: 'date', about: 'The day' },
  { name: 'run', about: 'A link' },
  { name: 'run title', about: 'What it tested' },
]

afterEach(() => vi.useRealTimers())

it('knows a field however it is written', () => {
  for (const name of [
    'title',
    'Run  Title',
    'date:DD.MM.YYYY',
    'time: HH[h]mm',
  ])
    expect([name, isField(name, fields)]).toEqual([name, true])
  for (const name of ['titel', '', 'run_title', 'date:Do', 'year:YYYY'])
    expect([name, isField(name, fields)]).toEqual([name, false])
})

it('says which one was meant', () => {
  expect(likeField('titel', fields)).toBe('title')
  expect(likeField('Run_titel', fields)).toBe('run title')
  expect(likeField('weather', fields)).toBeNull()
})

const marked = (dom: HTMLElement, name: string) =>
  [...dom.querySelectorAll(`.${name}`)].map(e => e.textContent)

it('underlines what is no field, only in a template', () => {
  const text = 'Name: {{title}}\n\n# {{ titel }} of {{date}}\n'
  const { view, type } = openNote(text, { fields })
  expect(marked(view.dom, 'note-field')).toEqual(['{{title}}', '{{date}}'])
  expect(marked(view.dom, 'note-field-wrong')).toEqual(['{{ titel }}'])
  expect(
    view.dom.querySelector('.note-field-wrong')?.getAttribute('data-tip')
  ).toContain('title')
  type('{{x}} ')
  expect(marked(view.dom, 'note-field-wrong')).toEqual(['{{x}}', '{{ titel }}'])

  const plain = openNote(text).view
  expect(marked(plain.dom, 'note-field')).toEqual([])
  expect(marked(plain.dom, 'note-field-wrong')).toEqual([])
})

it('offers the fields after {{ and leaves no bracket behind', async () => {
  const { view, read } = openNote('- {{ti|}}', { fields })
  startCompletion(view)
  await vi.waitFor(() =>
    expect(currentCompletions(view.state).map(c => c.label)).toEqual([
      'title',
      'run title',
    ])
  )
  const [first] = currentCompletions(view.state)
  const apply = first?.apply as (...args: unknown[]) => void
  apply(view, first, 2, 6)
  expect(read()).toBe('- {{title}}|')
})
