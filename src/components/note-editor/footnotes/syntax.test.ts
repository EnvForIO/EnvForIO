import { expect, it } from 'vitest'
import { noteLanguage } from '../markdown/language'

const NAMES = /^(FootnoteRef|InlineFootnote|Footnote|Link|InlineCode)$/

/** What the parser sees of these, as "name: text". */
function seen(text: string): string[] {
  const found: string[] = []
  noteLanguage.language.parser.parse(text).iterate({
    enter: ({ name, from, to }) => {
      if (NAMES.test(name)) found.push(`${name}: ${text.slice(from, to)}`)
    },
  })
  return found
}

it('finds marks in paragraphs, headings, lists, quotes and tables', () => {
  expect(seen('a[^1] and[^my-name].')).toEqual([
    'FootnoteRef: [^1]',
    'FootnoteRef: [^my-name]',
  ])
  expect(seen('# T[^1]')).toEqual(['FootnoteRef: [^1]'])
  expect(seen('- a[^1]\n\n> b[^2]')).toHaveLength(2)
  expect(seen('| a | b |\n|---|---|\n| c[^1] | d |')).toHaveLength(1)
  expect(seen('a[^1][^2]')).toHaveLength(2)
})

it('leaves code, formulas, escapes and links alone', () => {
  expect(seen('`[^a]`')).toEqual(['InlineCode: `[^a]`'])
  expect(seen('```\n[^a]\n[^b]: c\n^[d]\n```')).toEqual([])
  expect(seen('$x^2 [^a] ^[b]$ and x^2, x^{2}')).toEqual([])
  expect(seen('$$\n[^1]: a\n$$')).toEqual([])
  // Brackets without an address, as they were.
  expect(seen('\\[^1] and [^] and [^a b]')).toEqual([
    'Link: [^]',
    'Link: [^a b]',
  ])
  expect(seen('[^1](https://a.org)')).toHaveLength(1) // a link
  expect(seen('[^1](see there)')).toEqual(['FootnoteRef: [^1]'])
})

it('reads the text of a footnote with its further paragraphs', () => {
  const text =
    '[^1]: one *a*\nlazy\n\n    two\n\n    - three\n[^b]: four\n\nend'
  expect(seen(text)).toEqual([
    'Footnote: [^1]: one *a*\nlazy\n\n    two\n\n    - three',
    'Footnote: [^b]: four',
  ])
  expect(seen('para\n[^1]: a')).toEqual(['Footnote: [^1]: a'])
  expect(seen('[^1]:')).toEqual(['Footnote: [^1]:'])
  expect(seen('> [^1]: a\n>\n>     b\n\nc')).toEqual([
    'Footnote: [^1]: a\n>\n>     b',
  ])
  expect(seen('    [^1]: code')).toEqual([])
})

it('reads a footnote said on the spot', () => {
  expect(seen('a^[see [b](c) and `]`] d')).toEqual([
    'InlineFootnote: ^[see [b](c) and `]`]',
    'Link: [b](c)',
    'InlineCode: `]`',
  ])
  expect(seen('a^[b\nc] d')).toEqual(['InlineFootnote: ^[b\nc]'])
  expect(seen('a^[b and ^[ ]')).toEqual([])
  expect(seen('^['.repeat(4000))).toEqual([])
  expect(seen('^[a ^[b] c]')).toEqual([
    'InlineFootnote: ^[a ^[b] c]',
    'Link: [b]', // no footnote in a footnote
  ])
})
