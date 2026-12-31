import { afterEach, expect, it, vi } from 'vitest'
import {
  aroundNoteText,
  familyOf,
  NORMAL,
  rememberNoteText,
  startNoteText,
  tokensOf,
} from './note-text'

const css = () =>
  document.querySelector('style[data-note-text]')?.textContent ?? ''

afterEach(() => {
  localStorage.clear()
  rememberNoteText(NORMAL)
  localStorage.clear()
})

it('is what a note always looked like until something is chosen', () => {
  expect(tokensOf(NORMAL)).toMatchObject({
    '--note-font': 'var(--font-sans)',
    '--note-size': '1.0625rem',
    '--note-line-height': '1.8125rem',
    '--note-h1': '1.5rem',
    '--note-h1-line': '2.25rem',
    '--note-h2': '1.25rem',
    '--note-h2-line': '1.875rem',
    '--note-measure': '35rem',
  })
})

it('has whole pixels at every size, and a line as long as was chosen', () => {
  for (let size = 14; size <= 22; size++)
    for (const line of ['close', 'normal', 'open'] as const) {
      const tokens = tokensOf({ ...NORMAL, size, line })
      const px = parseFloat(tokens['--note-line-height']) * 16
      expect(px).toBe(Math.round(px))
      expect(px / size).toBeGreaterThan(1.4)
    }
  const measure = (width: 'narrow' | 'wide' | 'full', size = 17) =>
    parseFloat(tokensOf({ ...NORMAL, size, width })['--note-measure'])
  expect(measure('narrow')).toBeLessThan(35)
  expect(measure('wide')).toBeGreaterThan(35)
  expect(measure('full')).toBeGreaterThan(400)
  expect(measure('wide', 22)).toBeGreaterThan(measure('wide'))
})

it('stands a face with Chinese and Japanese behind each font', () => {
  expect(familyOf('Georgia')).toBe("'Georgia', var(--han-reading), serif")
  expect(familyOf('Calibri')).toContain('var(--han)')
  expect(familyOf('Cascadia Code')).toContain('var(--han)')
  expect(familyOf('Not a font')).toBe('var(--font-sans)')
})

it('is there at the next start, and follows another window', () => {
  rememberNoteText({ ...NORMAL, size: 20 })
  expect(css()).toContain('--note-size:1.25rem')
  localStorage.setItem('note-text', JSON.stringify({ size: 15 }))
  startNoteText()
  expect(css()).toContain('--note-size:0.9375rem')
  localStorage.setItem('note-text', JSON.stringify({ ...NORMAL, size: 19 }))
  window.dispatchEvent(new StorageEvent('storage', { key: 'note-text' }))
  expect(css()).toContain('--note-size:1.1875rem')
  localStorage.setItem('note-text', 'broken')
  window.dispatchEvent(new StorageEvent('storage', { key: 'note-text' }))
  expect(css()).toContain('--note-size:1.0625rem')
})

it('lets every editor look before the one change and after it', () => {
  const seen: string[] = []
  const keeper = (name: string) => (change: () => void) => {
    seen.push(`${name} ${css().includes('size:1.25rem') ? 'after' : 'before'}`)
    change()
    seen.push(`${name} ${css().includes('size:1.25rem') ? 'after' : 'before'}`)
  }
  rememberNoteText({ ...NORMAL, size: 14 })
  const stops = [aroundNoteText(keeper('a')), aroundNoteText(keeper('b'))]
  seen.length = 0
  rememberNoteText({ ...NORMAL, size: 20 })
  expect(seen.filter(what => what.endsWith('after')).sort()).toEqual([
    'a after',
    'b after',
  ])
  expect(seen).toHaveLength(4)
  stops.forEach(stop => stop())
  const change = vi.fn()
  const stop = aroundNoteText(change)
  rememberNoteText({ ...NORMAL, size: 20 }) // the same again
  expect(change).not.toHaveBeenCalled()
  stop()
})
