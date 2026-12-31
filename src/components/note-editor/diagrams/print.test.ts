import { afterEach, expect, it, vi } from 'vitest'
import css from '@/theme-variables.css?raw'
import { draw } from './engine'
import { PAPER, printOf, sharpness, withoutToday } from './print'

vi.mock('./engine', () => ({ draw: vi.fn() }))
afterEach(() => vi.restoreAllMocks())

it('has the light colours of the app, also in the dark', () => {
  const start = css.indexOf('--frame:')
  const light = css.slice(start, css.indexOf('.dark,', start))
  const token = (name: string) =>
    new RegExp(`--${name}: (#[\\da-f]{6});`).exec(light)?.[1]
  expect(PAPER).toEqual({
    isDark: false,
    background: token('background'),
    text: token('foreground'),
    line: token('muted-foreground'),
    box: token('selected'),
    boxText: token('selected-text'),
    group: token('muted'),
    border: token('border-strong'),
    late: token('destructive'),
    data: [
      'blue',
      'terracotta',
      'jade',
      'sand',
      'violet',
      'leaf',
      'orchid',
      'slate',
    ].map(name => token(`data-${name}`)),
  })
})

it('has 384 dots an inch, unless no canvas could hold them', () => {
  expect(sharpness(600, 400)).toBe(4)
  expect(sharpness(20_000, 100)).toBeCloseTo(0.8)
  const large = sharpness(5000, 4000)
  expect(5000 * large * 4000 * large).toBeCloseTo(40_000_000)
})

it('leaves out the line for today, unless the note asks for it', () => {
  expect(withoutToday('%% x\ngantt\n  a: 1d')).toBe(
    '%% x\ngantt\ntodayMarker off\n  a: 1d'
  )
  const asked = 'gantt\n  todayMarker stroke:#000\n  a: 1d'
  expect(withoutToday(asked)).toBe(asked)
  expect(withoutToday('pie\n "a": 1')).toBe('pie\n "a": 1')
})

it('draws for paper, whatever the page looks like', async () => {
  document.documentElement.classList.add('dark')
  vi.mocked(draw).mockResolvedValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10.5 20"><text>模型</text></svg>',
  })
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      decode = () => Promise.resolve()
    }
  )
  const pen = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    pen as unknown as null
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done =>
    done(new Blob(['png']))
  )
  const print = await printOf('gantt\n  a: 1d')
  document.documentElement.classList.remove('dark')
  vi.unstubAllGlobals()
  expect(print).toEqual({ width: 11, height: 20, png: btoa('png') })
  expect(pen.fillStyle).toBe('#ffffff')
  expect(pen.fillRect).toHaveBeenCalledWith(0, 0, 42, 80)
  const [, theme, width] = vi.mocked(draw).mock.calls[0] ?? []
  expect(theme).toMatchObject({ isDark: false, text: '#1e2729' })
  expect(width).toBe(560)
})

it('gives nothing for what cannot be drawn', async () => {
  vi.mocked(draw).mockResolvedValue({
    problem: { name: 'unfinished', line: 2 },
  })
  expect(await printOf('flowchart LR\n A -->')).toBeNull()
  vi.mocked(draw).mockResolvedValue({ svg: '<p>no</p>' })
  expect(await printOf('flowchart LR')).toBeNull()
})
