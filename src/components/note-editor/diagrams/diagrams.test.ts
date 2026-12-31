/** Diagrams: drawing, the check of what comes out, and the block in a note. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openNote } from '../test-editor'
import { brighter, contrast, fillUnder, mix } from './colors'
import type { DiagramTheme, Drawing } from './drawing'
import { widthFor } from './kind'
import { drawDiagram } from './mermaid'
import { safePicture } from './safe-svg'

const theme: DiagramTheme = {
  isDark: false,
  font: 'sans-serif',
  background: '#ffffff',
  text: '#1e2729',
  line: '#546265',
  box: '#dde9eb',
  boxText: '#004650',
  group: '#f1f4f5',
  border: '#cad3d5',
  late: '#ab1621',
  data: ['#346db2', '#a55f44', '#268769', '#9d8548', '#9378cf', '#5a8143'],
}
const svgOf = (drawing: Drawing) => ('svg' in drawing ? drawing.svg : null)
const wrongOf = async (source: string) => {
  const drawing = await drawDiagram(source, theme, 0)
  return 'problem' in drawing ? drawing.problem : null
}
const svgFor = async (source: string) =>
  svgOf(await drawDiagram(source, theme, 0)) ?? ''

beforeEach(() => {
  // jsdom has none, and says so each time.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it('takes only as much of a colour as leaves the text readable', () => {
  expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
  for (const color of theme.data)
    for (const [ink, ground] of [
      ['#1e2729', '#ffffff'],
      ['#dee4e6', '#1e2628'],
    ] as const)
      expect(
        contrast(ink, fillUnder(ink, color, ground, 0.9))
      ).toBeGreaterThanOrEqual(4.5)
})

describe('what is wrong', () => {
  it.each([
    ['', 'empty', null],
    ['hello there', 'unknownKind', 1],
    ['%% x\n42', 'noKind', 2],
    ['flowchart LR\n  A --> B\n  B -->', 'unfinished', 3],
    ['flowchart LR\n  A[one --> B', 'unclosed', 2],
    ['flowchart XX\n  A', 'unknownName', 1],
    ['---\ntitle: x\n---\nflowchart LR\n  A -> B', 'unexpected', 5],
    ['gitGraph\n  commit\n  branch 阈值', 'inQuotes', 3],
    ['sankey-beta\n原始,训练,3', 'onlyEnglish', 2],
    ['mindmap\n  a\n  b', 'notSo', 3],
    [`flowchart LR\n${'a'.repeat(60_000)}`, 'tooLarge', null],
    [
      `flowchart LR\n${Array.from({ length: 6000 }, () => 'a-->b').join('\n')}`,
      'tooLarge',
      null,
    ],
  ])('is said of %j', async (source, name, line) => {
    expect(await wrongOf(source)).toMatchObject({ name, line })
  })
})

describe('a diagram by someone who means no good', () => {
  const BAD =
    /<script|<\/a>|\son\w+=|javascript:|(?:href|src|style)="[^"]*https?:|foreignObject|<image|@import|url\((?!["']?#)/i

  it.each([
    'flowchart LR\n  A --> B\n  click A "javascript:alert(1)"',
    'flowchart LR\n  A --> B\n  click A "https://a.org" "tip"',
    'flowchart LR\n  A --> B\n  click A call alert(1)',
    'flowchart LR\n  A["<img src=x onerror=alert(1)>"] --> B["<script>alert(1)</script>"]',
    'flowchart LR\n  A["<a href=\'https://a.org\'>x</a>"] --> B["![x](https://a.org/a.png)"]',
    'flowchart LR\n  A@{ img: "https://a.org/a.png", label: "x" } --> B',
    'flowchart LR\n  A@{ icon: "logos:aws", label: "x" } --> B',
    'flowchart LR\n  A --> B\n  style A fill:url(https://a.org/a.svg#b)',
    'flowchart LR\n  classDef x fill:#fff,background:url(https://a.org/a.png)\n  A:::x --> B',
    '%%{init: {"securityLevel": "loose", "secure": [], "flowchart": {"htmlLabels": true}}}%%\nflowchart LR\n  A["<b onclick=alert(1)>x</b>"] --> B\n  click A "javascript:alert(1)"',
    'sequenceDiagram\n  participant A\n  link A: x @ https://a.org\n  A->>B: x',
    'classDiagram\n  class A\n  click A href "javascript:alert(1)" "x"',
  ])('comes out harmless: %s', async source => {
    const picture = safePicture(await svgFor(source))
    if (picture) expect(picture.svg).not.toMatch(BAD)
    else expect(await wrongOf(source)).not.toBeNull()
  })

  it.each([
    '%%{init: {"theme": "forest", "themeVariables": {"primaryColor": "#ff0000"}, "themeCSS": "* { fill: #ff0000 }", "fontFamily": "Evil"}}%%\nflowchart LR\n  A --> B',
    '---\nconfig:\n  theme: forest\n  fontFamily: Evil\n  themeCSS: "* { fill: #ff0000 }"\n---\nflowchart LR\n  A --> B',
  ])('keeps our colours and fonts: %s', async source => {
    const svg = await svgFor(source)
    expect(svg).toContain(theme.box)
    expect(svg).not.toMatch(/ff0000|Evil/i)
  })
})

describe('the check of a drawing', () => {
  const wrap = (inner: string, attributes = 'viewBox="0 0 10 20"') =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attributes}>${inner}</svg>`

  it('lets shapes and words pass, with the size of the view box', () => {
    const picture = safePicture(
      wrap(
        '<style>#a{fill:red}</style><defs><marker id="m"/></defs><path d="M0 0" marker-end="url(#m)"/><text>Hi</text>',
        'viewBox="0 0 10 20" width="100%" style="max-width: 10px" aria-label="A"'
      )
    )
    expect(picture).toMatchObject({ width: 10, height: 20, label: 'A' })
    expect(picture?.svg).toContain('url(#m)')
    expect(picture?.svg).toContain('fill:red')
    expect(picture?.svg).toContain('width="10"')
  })

  it.each([
    '<script>alert(1)</script>',
    '<g onclick="alert(1)" ONLOAD="alert(1)"/>',
    '<a href="https://a.org"><text>x</text></a>',
    '<a xlink:href="javascript:alert(1)"><text>x</text></a>',
    '<image href="https://a.org/a.png"/>',
    '<use href="https://a.org/a.svg#b"/>',
    '<foreignObject><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://a.org"/></foreignObject>',
    '<style>@import "https://a.org/a.css";</style>',
    '<style>#a{background:url(https://a.org/a.png)}</style>',
    '<style>#a{background:\\75rl(https://a.org/a.png)}</style>',
    '<rect style="fill:url(https://a.org/a.svg#b)"/>',
    '<rect fill="url(  &quot;//a.org/a.svg#b&quot;)"/>',
    '<animate attributeName="href" to="javascript:alert(1)"/>',
    '<filter><feImage href="https://a.org/a.png"/></filter>',
  ])('takes out %s', inner => {
    const { svg } = safePicture(wrap(inner)) ?? { svg: 'none' }
    expect(svg).not.toMatch(
      /a\.org|alert|<a[ >]|script|iframe|foreignObject|animate|feImage/i
    )
  })

  it('takes a link whose prefix is not declared, as Mermaid writes it', () => {
    const svg =
      '<svg viewBox="0 0 1 1"><a xlink:href="https://a.org" transform="translate(1)"><text>x</text></a></svg>'
    const picture = safePicture(svg)
    expect(picture?.svg).toContain('<g transform="translate(1)"><text>x')
    expect(picture?.svg).not.toContain('a.org')
  })

  it('refuses what is no drawing', () => {
    expect(safePicture('<p>no</p>')).toBeNull()
    expect(safePicture(wrap('', ''))).toBeNull()
    expect(safePicture(wrap('', 'viewBox="0 0 9e9 1"'))).toBeNull()
  })
})

describe('a block in a note', () => {
  const block = (...lines: string[]) =>
    ['```mermaid', 'flowchart LR', ...lines, '```'].join('\n')
  const find = (query: string) => document.querySelector<HTMLElement>(query)

  it('is drawn in its place, and a click opens the source', async () => {
    const text = `a|\n\n${block('A --> B')}\n\nb`
    const note = openNote(text)
    await vi.waitFor(() => expect(find('.note-diagram img')).not.toBeNull())
    expect(note.view.contentDOM.textContent).not.toContain('flowchart')
    find('.note-diagram img')?.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, button: 0 })
    )
    expect(note.read()).toContain('flowchart LR|')
    await vi.waitFor(() =>
      expect(note.view.contentDOM.textContent).toContain('flowchart')
    )
    await vi.waitFor(() =>
      expect(find('.note-diagram-live img')).not.toBeNull()
    )
  })

  it('keeps the last drawing while there is a mistake, and marks its line', async () => {
    const note = openNote(`a|\n\n${block('A --> B')}\n`)
    note.view.focus()
    const end = note.view.state.doc.toString().indexOf(' B')
    note.view.dispatch({ selection: { anchor: end } })
    await vi.waitFor(() =>
      expect(find('.note-diagram-live img')).not.toBeNull()
    )
    note.view.dispatch({ changes: { from: end, to: end + 2 } })
    await vi.waitFor(() => expect(find('.is-wrong img')).not.toBeNull())
    expect(find('.note-diagram-wrong')?.textContent).toContain('Line 2')
    await vi.waitFor(() =>
      expect(find('.cm-line.note-wrong-line')?.textContent).toBe('A -->')
    )
    note.undo()
    await vi.waitFor(() => expect(find('.note-wrong-line')).toBeNull())
  })

  it('shows its source and what is wrong while it is not edited', async () => {
    openNote(`a|\n\n${block('A -->')}\n`)
    await vi.waitFor(() =>
      expect(find('.note-diagram .note-wrong-line')?.textContent).toBe('A -->')
    )
  })

  it('is code as before in any other language, or while it is left open', () => {
    openNote('a|\n\n```py\nmermaid = 1\n```\n\n```mermaid\nflowchart LR')
    expect(find('.note-diagram')).toBeNull()
  })
})

describe('a chart for the width it has', () => {
  const GANTT =
    'gantt\n  dateFormat YYYY-MM-DD\n  section Runs\n    Baseline :a, 2026-12-01, 12d\n    Ablation :after a, 12d'
  const read = async (source: string, width: number) => {
    const drawing = await drawDiagram(source, theme, width)
    const picture = safePicture(svgOf(drawing) ?? '')
    if (!picture) throw new Error('No picture')
    const page = new DOMParser().parseFromString(picture.svg, 'image/svg+xml')
    return { ...picture, page }
  }

  it.each([340, 560, 760])('draws a gantt chart %i px wide', async width => {
    const { page, ...picture } = await read(GANTT, width)
    expect(picture.width).toBe(width)
    const texts = [...page.querySelectorAll('text')]
    for (const text of texts)
      expect(Number(text.getAttribute('font-size'))).toBeGreaterThanOrEqual(12)
    const dates = texts.filter(({ textContent }) => /^\d{4}-/.test(textContent))
    expect(dates.length).toBeGreaterThanOrEqual(2)
    const at = dates.map(date => Number(date.getAttribute('x')))
    at.slice(1).forEach((x, i) => {
      expect(x - (at[i] ?? 0)).toBeGreaterThan(70)
    })
  })

  it('takes more only when its words need it', async () => {
    const long = 'A name that is much too long for so little room'
    const { width } = await read(GANTT.replace('Ablation', long), 340)
    expect(width).toBeGreaterThan(340)
  })

  it('lets a timeline go down when it does not fit, unless it says how', async () => {
    const source =
      'timeline\n  2015 : U-Net\n  2018 : nnU-Net\n  2021 : TransUNet\n  2024 : SAM'
    expect((await read(source, 560)).width).toBeLessThan(700)
    const across = source.replace('timeline', 'timeline LR')
    expect((await read(across, 560)).width).toBeGreaterThan(700)
  })

  it('draws a timeline in no colours but ours', async () => {
    const source = 'timeline\n  2015 : U-Net\n  2018 : nnU-Net'
    const svg = svgOf(await drawDiagram(source, theme, 560)) ?? ''
    for (const color of theme.data.slice(0, 2)) {
      const fill = fillUnder(theme.text, color, theme.background, 0.45)
      expect(svg).toContain(fill)
      expect(svg).not.toContain(brighter(fill))
    }
  })

  it('draws charts no wider than the text', async () => {
    for (const source of [
      'xychart-beta\n  x-axis [a, b]\n  bar [1, 2]',
      'quadrantChart\n  a: [0.2, 0.8]',
      'sankey-beta\na,b,1',
    ])
      expect((await read(source, 340)).width).toBeLessThanOrEqual(345)
  })

  it('asks for a new one only every few px, and only for charts', () => {
    expect(widthFor(GANTT, 565)).toBe(widthFor(GANTT, 575))
    expect(widthFor(`---\ntitle: x\n---\n%% y\n${GANTT}`, 760)).toBe(760)
    expect(widthFor('flowchart LR\n  A', 565)).toBe(0)
  })
})
