/** Citing in a real editor; the library is made up. */
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queryClient } from '@/lib/query-client'
import { commands, type Citation, type CitedPaper } from '@/lib/tauri-bindings'
import { host } from '../host'
import { openNote } from '../test-editor'
import { addEquation, choosePaper, startCiting } from './change'
import { inlineHtml } from '../preview/inline-dom'

const paper = (key: string, author: string, title: string): CitedPaper => ({
  key,
  reference: `paper:zotero:${key}`,
  title,
  authors: [`Ann ${author}`, 'Bo Li', 'Cy Wu'],
  wholeNames: [],
  year: 2025,
  venue: 'JAIR',
})
const PAPERS = [
  paper('rivera2025silence', 'Rivera', 'Silence as a signal'),
  paper('okonkwo2024gates', 'Okonkwo', 'Learned gates'),
]
PAPERS.push({
  ...paper('chen2023', 'Chen', '多智能体协作'),
  authors: ['晓明 陈', '李华', '王芳'],
  year: 2023,
})
const known = (key: string): Citation => ({
  key,
  paper: PAPERS.find(p => p.key === key) ?? null,
  isUnsure: false,
  others: [],
  wasKnown: false,
})
const ok = <T>(data: T) => ({ status: 'ok' as const, data })

vi.mock('@/lib/tauri-bindings', async original => ({
  ...(await original<object>()),
  commands: {
    getCitations: vi.fn(),
    suggestCitations: vi.fn(),
    keepCitationKeys: vi.fn(),
    citePaper: vi.fn(),
  },
}))

beforeEach(() => {
  queryClient.clear()
  vi.clearAllMocks()
  vi.mocked(commands.getCitations).mockImplementation(keys =>
    Promise.resolve(ok(keys.map(known)))
  )
  vi.mocked(commands.suggestCitations).mockImplementation(search => {
    const papers = PAPERS.filter(p =>
      `${p.title} ${p.authors.join(' ')}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
    return Promise.resolve(ok({ papers, total: papers.length }))
  })
  vi.mocked(commands.keepCitationKeys).mockResolvedValue(ok(null))
  vi.mocked(commands.citePaper).mockResolvedValue(ok(null))
})
afterEach(() => void vi.useRealTimers())

const list = () => document.querySelector('.note-cite-list')
const rows = () =>
  [...document.querySelectorAll('.note-cite-list [role=option]')].map(
    row => row.textContent
  )
const settled = (ms = 5) => act(() => new Promise(done => setTimeout(done, ms)))
const drawn = (dom: ParentNode) =>
  [...dom.querySelectorAll('.note-cite')].map(cite => cite.textContent)

it('offers papers after an @ and cites with Enter, in one step of Undo', async () => {
  const note = openNote('It is quiet |.')
  note.type('@riv')
  await settled()
  expect(rows()).toEqual(['Silence as a signalRivera et al.2025'])
  note.press('Enter')
  expect(note.read()).toBe('It is quiet [@rivera2025silence]|.')
  expect(list()).toBeNull()
  expect(commands.citePaper).toHaveBeenCalledWith(
    'rivera2025silence',
    'paper:zotero:rivera2025silence'
  )
  note.undo()
  expect(note.read()).toBe('It is quiet @riv|.')
})

it('adds another with ; and a page with , and tidies up what is left', async () => {
  const note = openNote('Quiet |')
  note.type('@riv')
  await settled()
  note.type(';')
  expect(note.read()).toBe('Quiet [@rivera2025silence; @|]')
  await settled()
  expect(rows()).toHaveLength(3)
  note.type('oko')
  await settled()
  note.type('，') // a Chinese comma
  expect(note.read()).toBe(
    'Quiet [@rivera2025silence; @okonkwo2024gates, p. |]'
  )
  note.type('4')
  note.press('Enter')
  expect(note.read()).toBe(
    'Quiet [@rivera2025silence; @okonkwo2024gates, p. 4]|'
  )

  const other = openNote('[@rivera2025silence; @|] after')
  other.view.focus()
  await settled(200)
  expect(drawn(other.view.dom)).toEqual([]) // the source, all of it
  other.press('Enter')
  expect(other.read()).toBe('[@rivera2025silence]| after')
  const mail = openNote('[bob@lab.org|]')
  mail.press('Enter')
  expect(mail.read()).toBe('[bob@lab.org\n|]')
})

it('puts a paper into the sentence with Shift+Enter', async () => {
  const note = openNote('As |')
  note.type('@riv')
  await settled()
  note.press('Enter', true)
  expect(note.read()).toBe('As @rivera2025silence|')
})

it.each([
  // In Chinese or Japanese text: a space before, braces for the end.
  ['正如|', '正如 @{rivera2025silence}|'],
  ['正如|指出', '正如 @{rivera2025silence}|指出'],
  ['见，|', '见，@{rivera2025silence}|'],
  ['これは |', 'これは @{rivera2025silence}|'],
  // Elsewhere the plain key, unless a letter follows.
  ['As |, too', 'As @rivera2025silence|, too'],
  ['As |x', 'As @{rivera2025silence}|x'],
  ['[见|]', '[见 @rivera2025silence]|'],
])('writes %s so that Pandoc reads it', async (text, after) => {
  const note = openNote(text)
  note.type('@riv')
  await settled()
  note.press('Enter', true)
  expect(note.read()).toBe(after)
  note.undo()
  const at = text.indexOf('|')
  expect(note.read()).toBe(`${text.slice(0, at)}@riv|${text.slice(at + 1)}`)
})

it('goes on in brackets that are there', async () => {
  const note = openNote('[see |')
  note.type('@riv')
  await settled()
  note.press('Enter')
  expect(note.read()).toBe('[see @rivera2025silence]|')
})

it.each([
  'bob|',
  '`a |`',
  '```\n|\n```',
  '$x |$',
  '[[Note |',
  '[a](|)',
  '[a](https://a.b/|)',
  '5 @ 3|',
])('offers nothing in %s', async text => {
  const note = openNote(text)
  note.type('@riv')
  await settled()
  expect(list()).toBeNull()
})

it('offers nothing for a name that no paper has, and Escape ends it', async () => {
  const note = openNote('Ask |')
  note.type('@zoe')
  await settled()
  expect(list()).toBeNull()
  const other = openNote('Ask |')
  other.type('@riv')
  await settled()
  other.press('Escape')
  expect(list()).toBeNull()
  other.type('e')
  await settled()
  expect(list()).toBeNull()
  expect(other.read()).toBe('Ask @rive|')
})

it('draws citations, and leaves names and labels of others alone', async () => {
  const { view } = openNote(
    'A [see @rivera2025silence, p. 4; -@okonkwo2024gates].\n' +
      'As @rivera2025silence [p. 4], @bob and @zoe1984 say. [@gone] @fig:a'
  )
  await settled(200)
  expect(drawn(view.dom)).toEqual([
    '(see Rivera et al., 2025, p. 4; 2025).',
    'Rivera et al. (2025, p. 4),',
    '(gone)',
  ])
  expect(view.dom.querySelector('.note-cited-lost')?.textContent).toBe('gone')
  expect(commands.keepCitationKeys).not.toHaveBeenCalled()
})

it('draws Chinese names as Chinese papers do', async () => {
  const { view } = openNote('见 [@chen2023]，@chen2023 指出', {
    keepsPlace: true,
  })
  await settled(200)
  expect(drawn(view.dom)).toEqual(['(陈晓明 等, 2023)，', '陈晓明等 (2023)'])
  expect(view.dom.querySelector('.note-references li')).toHaveTextContent(
    '陈晓明、李华、王芳 (2023). 多智能体协作. JAIR.'
  )
})

it('numbers equations and refers to them', async () => {
  const { view } = openNote(
    '$$\nx\n$$ {#eq:one}\n\nIn @eq:two and [@eq:one], not @eq:no.\n\n$$ y $$ {#eq:two}'
  )
  await settled()
  const signs = view.dom.querySelectorAll('.note-formula-number')
  expect([...signs].map(sign => sign.textContent)).toEqual(['(1)', '(2)'])
  expect(drawn(view.dom)).toEqual(['Equation (2)', '(1),', 'eq:no.'])
  view.dispatch({ changes: { from: 0, to: 18, insert: '' } })
  expect(drawn(view.dom)).toEqual(['Equation (1)', 'eq:one,', 'eq:no.'])
})

it('offers the equations of the note after @eq', async () => {
  const note = openNote('$$ y $$ {#eq:limit}\n\nIn |')
  note.type('@eq')
  await settled()
  expect(rows()).toEqual(['Equation (1)eq:limit'])
  note.press('Enter')
  expect(note.read()).toContain('In @eq:limit|')
  expect(commands.citePaper).not.toHaveBeenCalled()
})

it('refers with \\ref and \\eqref, too', async () => {
  const { view } = openNote(
    '\\begin{align} a \\label{one} \\\\ b \\label{eq:two} \\end{align}\n\n' +
      'By \\eqref{one}, \\ref{eq:two} and @eq:two; \\eqref{no}, \\ref{fig:a}, `\\ref{one}`.\n\n' +
      '\\begin{equation} c \\tag{$x$} \\label{three} \\end{equation}\n\n\\eqref{three}'
  )
  await settled()
  expect(drawn(view.dom)).toEqual([
    '(1),',
    '2',
    'Equation (2);',
    'no,',
    expect.stringMatching(/^\(.*x.*\)$/),
  ])
  expect(view.dom.querySelectorAll('.note-cited-lost')).toHaveLength(1)
  expect(view.dom.textContent).toContain('\\ref{fig:a}')
})

it('offers a \\label that no @ can name', async () => {
  const note = openNote(
    '\\begin{equation} y \\label{limit} \\end{equation}\n\nIn |'
  )
  note.type('@eq:li')
  await settled()
  expect(rows()).toEqual(['Equation (1)limit'])
  note.press('Enter')
  expect(note.read()).toContain('In \\eqref{limit}|')
})

it('lists the references below, never in the text', async () => {
  const onChange = vi.fn()
  const text = 'A [@rivera2025silence] [@gone] [@rivera2025silence]'
  const { view } = openNote(text, { keepsPlace: true, onChange })
  await settled(200)
  const items = view.dom.querySelectorAll('.note-references li')
  expect([...items].map(item => item.textContent)).toEqual([
    'Rivera, A., Li, B., & Wu, C. (2025). Silence as a signal. JAIR.',
    'gone is not in your library. Choose the paper',
  ])
  expect(onChange).not.toHaveBeenCalled()
  expect(host(view.state).keepsPlace).toBe(true)
  view.dispatch({ changes: { from: 0, to: text.length } })
  await settled(200)
  expect(view.dom.querySelector('.note-references')).toBeNull()
})

it('puts the chosen paper everywhere in one step', () => {
  const note = openNote('[@old, p. 4] and @old| but not `@old`')
  const [first] = PAPERS
  if (first) choosePaper(note.view, 'old', first)
  expect(note.read()).toBe(
    '[@rivera2025silence, p. 4] and @rivera2025silence| but not `@old`'
  )
  note.undo()
  expect(note.read()).toContain('[@old, p. 4] and @old|')
})

it('chooses a paper in a text without spaces for Pandoc, too', () => {
  const note = openNote('正如@old指出，-@old说 [-@old]')
  const [first] = PAPERS
  if (first) choosePaper(note.view, 'old', first)
  expect(note.view.state.doc.toString()).toBe(
    '正如 @{rivera2025silence}指出，-@{rivera2025silence}说 [-@rivera2025silence]'
  )
})

it('keeps the keys that are written, not those that are shown', async () => {
  const note = openNote('A [@rivera2025silence] |')
  await settled(1200)
  expect(commands.keepCitationKeys).not.toHaveBeenCalled()
  note.type('[@okonkwo2024gates]')
  await settled(1200)
  expect(commands.keepCitationKeys).toHaveBeenCalledExactlyOnceWith([
    'okonkwo2024gates',
  ])
})

it('draws citations in the cells of a table', async () => {
  const { view } = openNote(
    '\n\n| a | b |\n| --- | --- |\n| x [@rivera2025silence] | y |\n'
  )
  await settled(200)
  expect(drawn(view.dom)).toEqual(['(Rivera et al., 2025)'])
  const cell = document.createElement('td')
  cell.append(inlineHtml('[@a]'))
  expect(cell.querySelector('[data-cite]')?.textContent).toBe('[@a]')
})

it('starts from the menu of the note', async () => {
  const note = openNote('One|')
  startCiting(note.view)
  await settled()
  expect(note.read()).toBe('One @|')
  expect(rows()).toHaveLength(3)
  const other = openNote('One|\n\nTwo')
  addEquation(other.view)
  expect(other.read()).toBe('One\n\n$$\n|\n$$ {#eq:1}\n\nTwo')
})
