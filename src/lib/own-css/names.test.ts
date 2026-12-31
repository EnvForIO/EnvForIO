/** The names the user guide promises for the user's own CSS are all there. */
import { expect, it } from 'vitest'
import guide from '../../../docs/userguide/userguide.md?raw'
import theme from '../../theme-variables.css?raw'
import { NORMAL, tokensOf } from '../note-text'

const code = Object.values(
  import.meta.glob<string>(
    ['../../**/*.{ts,tsx}', '!../../**/*.test.{ts,tsx}', '!../bindings.ts'],
    { query: '?raw', import: 'default', eager: true }
  )
).join('\n')

const section = guide.split('### Your own CSS')[1] ?? ''
const rows = section.split('\n').filter(line => line.startsWith('| `'))
const names = rows.flatMap(row =>
  [...(row.split('|')[1] ?? '').matchAll(/`([^`]+)`/g)].map(m => m[1] ?? '')
)

it('has a list in the guide', () => {
  expect(names.length).toBeGreaterThan(30)
})

it.each(names.filter(name => name.startsWith('--')))('sets %s', name => {
  const isSet = theme.includes(`  ${name}:`) || name in tokensOf(NORMAL)
  expect(isSet).toBe(true)
})

// CodeMirror gives its lines their class itself.
it.each(names.filter(name => /^\.(?!cm-)/.test(name)))('uses %s', name => {
  const isWord = new RegExp(`['"\`\\s]${name.slice(1)}['"\`\\s]`)
  // The three headings are made of one word and a number.
  const isHeading = /^\.note-h[123]$/.test(name) && code.includes('note-h${')
  expect(isHeading || isWord.test(code)).toBe(true)
})
