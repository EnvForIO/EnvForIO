import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import cases from '../../../../src-tauri/src/domain/notes/property_cases.json'
import { propertiesOf } from './read'
import { topOf, topOfInput } from './top'

const of = (yaml: string) =>
  propertiesOf(Text.of(`---\n${yaml}\n---\nText`.split('\n')))

describe('reading properties', () => {
  // Rust asks a YAML parser about the same texts.
  it.each(cases)('says of $text what a YAML parser does', ({ text, read }) => {
    const top = propertiesOf(Text.of(text.split('\n')))
    expect(top?.isSure).toBe(true)
    const said = top?.properties.map(({ name, kind, value, items }) => [
      name.text,
      kind,
      kind === 'list'
        ? items.map(item => item.text)
        : kind === 'checkbox'
          ? value.text.toLowerCase()
          : ['source', 'empty'].includes(kind)
            ? ''
            : value.text,
    ])
    expect(said).toEqual(read)
  })

  it.each([
    ['a name that is there twice', 'a: b\na: c'],
    ['a quote that is not closed', 'a: "b\nc: d'],
    ['a bracket that is not closed', 'a: [b\nc: d'],
    ['a list closed at the edge', 'a: [\n  b\n]\nc: d'],
    ['a tab before a value', 'a:\n\t- b'],
    ['a merge', 'x: 1\n<<: *a'],
  ])('is not sure of %s', (_, yaml) => {
    expect(of(yaml)?.isSure).toBe(false)
  })

  it.each([
    ['a line that is no property', 'a: b\nwhat is this'],
    ['a question', 'x: 1\n? a\n: b'],
    ['a list and no names', 'x: 1\n[a]: b'],
    ['nothing', ''],
    ['only a comment', '# mine'],
  ])('takes %s between two rules for a text', (_, yaml) => {
    expect(of(yaml)).toBeNull()
  })

  it('knows where they begin and end, in a long note, too', () => {
    const topIn = (text: string) => topOf(Text.of(text.split('\n')))
    expect(topIn('---\na: b\n...')).toEqual({ start: 4, close: 9, to: 12 })
    const long = `a: b\n${'  - a line of a list\n'.repeat(5000)}`
    for (const [yaml, end] of [
      ['a: b\n', '---'],
      [long, '---'],
      [long, '...  '],
      [long, 'Words'],
      [`Words\n${long}`, '---'],
    ]) {
      const text = `---\n${yaml}${end}\nText`
      const input = {
        length: text.length,
        read: (from: number, to: number) => text.slice(from, to),
      }
      expect(topOfInput(input)).toEqual(topIn(text))
    }
  })
})
