import { expect, it, vi } from 'vitest'
import { Transaction } from '@codemirror/state'
import cases from '../../../../src-tauri/src/domain/notes/todo_cases.json'
import { openNote } from '../test-editor'
import { dayIn, dayInWords } from './read'
import { setDay, writeTypedDays } from './write'

const TODAY = '2026-12-30' // a Wednesday

const open = (text: string) => openNote(text, { today: TODAY })
const text = ({ view }: ReturnType<typeof open>) => view.state.doc.toString()
const settled = () => new Promise(resolve => setTimeout(resolve))
/** The cursor goes to the start of the note. */
const leave = async ({ view }: ReturnType<typeof open>) => {
  view.dispatch({ selection: { anchor: 0 } })
  await settled()
}
const shown = ({ view }: ReturnType<typeof open>, name: string) =>
  [...view.dom.querySelectorAll(name)].map(e => e.textContent)

it.each(cases)('reads a day as Rust does: $words', ({ words, day, due }) => {
  const read = dayIn(words)
  expect(read?.date).toBe(day)
  if (read) expect(read.isDue).toBe(due ?? false)
})

it.each([
  ['rerun seed 3 fri', '2027-01-01', false],
  ['rerun seed 3 due tomorrow', '2026-12-31', true],
  ['交报告 周五', '2027-01-01', false],
  ['交报告 周五前', '2027-01-01', true],
  ['交报告，1月15日', '2027-01-15', false],
  ['交报告 明天', '2026-12-31', false],
])('offers the day in %s', (words, date, isDue) => {
  expect(dayInWords(words, TODAY)).toMatchObject({ date, isDue })
})

it.each([
  'slides for tomorrow',
  'every fri',
  'fri',
  '整理周五组会记录',
  '交报告周五',
  '明天 开会', // at the start: the line would have to be turned around
  'rerun 2027-01-02',
])('offers none in %s', words => {
  expect(dayInWords(words, TODAY)).toBeNull()
})

it('writes out a day typed here when the cursor leaves the line', async () => {
  const note = open('# List\n\n- [ ] rerun|\n\nend')
  note.type(' fri')
  await settled()
  expect(text(note)).toContain('rerun fri\n') // not while the line is in use
  expect(shown(note, '.todo-chip')).toEqual(['Fri'])
  await leave(note)
  expect(text(note)).toBe('# List\n\n- [ ] rerun 2027-01-01\n\nend')
  // One Undo, and then the words stay.
  note.undo()
  expect(text(note)).toContain('rerun fri\n')
  await leave(note)
  expect(text(note)).toContain('rerun fri\n')
})

it('goes on with Enter, and writes "due" and Chinese days', async () => {
  const note = open('- [ ] send it|')
  note.type(' due jan 15')
  note.press('Enter')
  await settled()
  expect(text(note)).toBe('- [ ] send it due 2027-01-15\n- [ ] ')
  note.type('交报告 周五前')
  await leave(note)
  expect(text(note)).toContain('- [ ] 交报告 due 2027-01-01')
})

it('keeps the words after the cross of the chip', async () => {
  const note = open('x\n- [ ] call Ann|')
  note.type(' fri')
  const chip = note.view.dom.querySelector<HTMLElement>('button.todo-chip')
  expect(chip?.getAttribute('aria-label')).toBe('Fri. Keep "fri" as words')
  chip?.click()
  expect(shown(note, '.todo-chip')).toEqual([])
  await leave(note)
  expect(text(note)).toContain('call Ann fri')
  expect(shown(note, '.todo-loose')).toEqual([])
})

it('only underlines a day from another program, or pasted', async () => {
  const note = open('x\n- [ ] call Ann|\n- [ ] old fri')
  const { view } = note
  view.dispatch({
    changes: { from: view.state.selection.main.head, insert: ' tomorrow' },
    annotations: Transaction.remote.of(true),
  })
  // A letter at the start of a line is no new day.
  const at = text(note).indexOf('old')
  view.dispatch({
    changes: { from: at, insert: 'very ' },
    selection: { anchor: at + 5 },
    userEvent: 'input.type',
  })
  view.dispatch({
    changes: { from: view.state.doc.length, insert: '\n- [ ] new fri' },
    selection: { anchor: 0 },
    userEvent: 'input.paste',
  })
  await settled()
  const before = text(note)
  writeTypedDays(view, true)
  expect(text(note)).toBe(before)
  expect(shown(note, '.todo-loose')).toEqual(['tomorrow', 'fri', 'fri'])

  const loose = view.dom.querySelectorAll('.todo-loose')[1]
  loose?.dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true, button: 0 })
  )
  expect(text(note)).toBe(before.replace('very old fri', 'very old 2027-01-01'))
  note.undo()
  expect(text(note)).toBe(before)
})

it('leaves alone what is no open to-do', async () => {
  const start = '```\n- [ ] code\n```\n\n- item\n\n- [x] done\n'
  for (const line of ['- [ ] code', '- item', '- [x] done']) {
    const note = open(start.replace(line, `${line}|`))
    note.type(' fri')
    await leave(note)
    expect(text(note)).toContain(`${line} fri\n`)
  }
  const template = openNote('x\n- [ ] read it|') // no `today`
  template.type(' fri')
  await leave(template)
  expect(template.view.state.doc.toString()).toContain('read it fri')
  expect(template.view.dom.querySelector('[class*=todo-]')).toBeNull()
})

it('writes the day into the note as typing does', async () => {
  const onChange = vi.fn()
  const note = openNote('* [ ] ask|\r\nx\r\n', { today: TODAY, onChange })
  note.type(' fri')
  writeTypedDays(note.view, true) // the editor closes
  expect(onChange).toHaveBeenLastCalledWith('* [ ] ask 2027-01-01\r\nx\r\n')
})

it('shows a day in words of the app, late ones in red', () => {
  const note = open(
    '- [ ] a 2027-01-01\n- [ ] b due 2026-12-28\n- [x] c 2026-12-28\n- [ ] d\n'
  )
  expect(shown(note, '.todo-day')).toEqual([
    'Fri',
    'Due Dec 28',
    'Dec 28',
    'Add a day',
  ])
  expect(shown(note, '.todo-late')).toEqual(['Due Dec 28'])
})

it('draws the day of Obsidian without its sign, which stays in the text', () => {
  const note = open('|\n- [ ] pay rent 📅 2027-01-01\n')
  const line = () => [...note.view.dom.querySelectorAll('.cm-line')][1]
  expect(line()?.textContent).toMatch(/^[^📅]*pay rent[^📅]*$/u)
  expect(shown(note, '.todo-day')).toHaveLength(1)
  setDay(note.view, 1, '2027-02-03')
  expect(text(note)).toBe('\n- [ ] pay rent 📅 2027-02-03\n')
  setDay(note.view, 1, null)
  expect(text(note)).toBe('\n- [ ] pay rent\n')
})
