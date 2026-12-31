import { ChangeSet, type ChangeSpec, Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { type Property, propertiesOf, type Top } from './read'
import * as write from './write'

const docOf = (yaml: string) => Text.of(`---\n${yaml}\n---\nText`.split('\n'))

function topOf(doc: Text): Top {
  const top = propertiesOf(doc)
  if (!top) throw new Error('no properties')
  return top
}

const apply = (doc: Text, change: ChangeSpec | null): Text =>
  change ? ChangeSet.of(change, doc.length).apply(doc) : doc

/** The YAML after `change` of the property `a`. */
function after(
  yaml: string,
  change: (doc: Text, property: Property, top: Top) => ChangeSpec | null
): string {
  const doc = docOf(yaml)
  const top = topOf(doc)
  const property = top.properties.find(({ name }) => name.text === 'a')
  if (!property) throw new Error('no property a')
  const text = apply(doc, change(doc, property, top)).toString()
  return text.replace(/^---\n/, '').replace(/\n---\nText$/, '')
}

describe('a value', () => {
  it.each([
    ['a: b', 'c', 'a: c'],
    ['a:   b   # why', 'c d', 'a:   c d   # why'],
    ['a:', 'c', 'a: c'],
    ['a: ', 'c', 'a: c'],
    ['a: # why', 'c', 'a: c # why'],
    ['a:   # why', 'c', 'a: c  # why'],
    ['a: "b"', 'c "d" \\', 'a: "c \\"d\\" \\\\"'],
    ["a: 'b' # x", "it's", "a: 'it''s' # x"],
    ['a: b', 'c: d', 'a: "c: d"'],
    ['a: b', '[[Note]]', 'a: "[[Note]]"'],
    ['a: b', '#tag', 'a: "#tag"'],
    ['a: b', 'c # d', 'a: "c # d"'],
    ['a: b', 'yes', 'a: "yes"'],
    ['a: b', '007', 'a: "007"'],
    ['a: b', '2027-01-02', 'a: 2027-01-02'],
    ['a: b', '3.5', 'a: 3.5'],
    ['a: b', '- c', 'a: "- c"'],
    ['a: b', '注意力：一', 'a: 注意力：一'],
    ['a: b # why', '', 'a:  # why'],
    ['a: "b"', '', 'a: ""'],
  ])('%s with %s is %s', (yaml, text, result) => {
    expect(after(yaml, (doc, p) => write.setValue(doc, p, text))).toBe(result)
  })

  it('keeps how true and false are written', () => {
    const turned = (yaml: string, on: boolean) =>
      after(yaml, (doc, p) => write.setChecked(doc, p, on))
    expect(turned('a: true # x', false)).toBe('a: false # x')
    expect(turned('a: True', false)).toBe('a: False')
    expect(turned('a: FALSE', true)).toBe('a: TRUE')
    expect(turned('a:', true)).toBe('a: true')
    expect(turned('a: # x', false)).toBe('a: false # x')
  })
})

describe('a list', () => {
  const add = (yaml: string, text: string) =>
    after(yaml, (doc, p) => write.addItem(doc, p, text))
  const remove = (yaml: string, index: number) =>
    after(yaml, (doc, p) => write.removeItem(doc, p, index))

  it('grows in the way it is written', () => {
    expect(add('a: [b,  c] # x', 'd')).toBe('a: [b,  c, d] # x')
    expect(add('a: []', 'd, e')).toBe('a: ["d, e"]')
    expect(add('a: [ ]', 'd')).toBe('a: [d]')
    expect(add('a:\n    -  b # x\n# y\nz: 1', 'd')).toBe(
      'a:\n    -  b # x\n    -  d\n# y\nz: 1'
    )
    expect(add('a:\n- b\nz: 1', '[[N]]')).toBe('a:\n- b\n- "[[N]]"\nz: 1')
    expect(add('a: [] # see [1]', 'd')).toBe('a: [d] # see [1]')
    expect(add('a: # x\nz: 1', 'd')).toBe('a: # x\n  - d\nz: 1')
  })

  it('loses one and nothing else', () => {
    expect(remove('a: [b, "c",  d]', 1)).toBe('a: [b, d]')
    expect(remove('a: [b, c]', 1)).toBe('a: [b]')
    expect(remove('a: [b]', 0)).toBe('a: []')
    expect(remove('a: [b,] # [1]', 0)).toBe('a: [] # [1]')
    expect(remove('a: [ b , ]', 0)).toBe('a: [  ]')
    expect(remove('a: [b, c,]', 1)).toBe('a: [b,]')
    expect(remove('a:\n  # x\n  - b\n  - c # y\n  - d', 1)).toBe(
      'a:\n  # x\n  - b\n  - d'
    )
    expect(remove('a:\n  - b\nz: 1', 0)).toBe('a:\nz: 1')
  })
})

describe('a list of one that becomes a value', () => {
  it('keeps its comments', () => {
    const out = (yaml: string) =>
      after(yaml, (doc, p) => write.takeOut(doc, p) as unknown as ChangeSpec)
    expect(out('a: [b] # x')).toBe('a: b # x')
    expect(out('a :\n  - b\nz: 1')).toBe('a : b\nz: 1')
    expect(out('a: # x\n  # y\n  - b # c\n  # d')).toBe(
      'a: b # x\n  # y\n  # c\n  # d'
    )
  })
})

describe('whole properties', () => {
  it('goes with its lines, and the last one with the dashes', () => {
    const gone = (yaml: string) =>
      after(yaml, (doc, p, top) => write.remove(doc, top, p))
    expect(gone('# x\na:\n  - b\n\n# y\nz: 1')).toBe('# x\n\n# y\nz: 1')
    expect(gone('z: 1\na: b')).toBe('z: 1')
    const all = (yaml: string) => {
      const doc = docOf(yaml)
      const top = topOf(doc)
      const [only] = top.properties
      return only && apply(doc, write.remove(doc, top, only)).toString()
    }
    expect(all('a: b')).toBe('Text')
    expect(all('# mine\na: b')).toBe('---\n# mine\n---\nText')
  })

  it('comes below the others, or with the dashes', () => {
    const add = (text: string, name: string, isTyped = false) => {
      const doc = Text.of(text.split('\n'))
      const change = write.add(doc, propertiesOf(doc), name, '', isTyped)
      return apply(doc, change).toString()
    }
    expect(add('---\na: b\n# x\n---\nT', 'c')).toBe(
      '---\na: b\nc:\n# x\n---\nT'
    )
    expect(add('---\n---\nT', 'c: d')).toBe('---\n"c: d":\n---\nT')
    expect(add('# T', 'c')).toBe('---\nc:\n---\n# T')
    expect(add('', 'c')).toBe('---\nc:\n---\n')
    expect(add('---', 'c', true)).toBe('---\nc:\n---\n')
    expect(add('---\nT', 'c', true)).toBe('---\nc:\n---\nT')
    // A rule that was there before stays one.
    expect(add('---\nA day.\n---\nT', 'c')).toBe(
      '---\nc:\n---\n---\nA day.\n---\nT'
    )
  })

  it('has another name in the same quotes', () => {
    const named = (yaml: string) =>
      after(yaml, (_, p) => write.rename(p, 'b #c'))
    expect(named('a : 1 # x')).toBe('"b #c" : 1 # x')
    expect(named("'a': 1")).toBe("'b #c': 1")
  })
})

// ---------------------------------------------------------------------------

/** The same numbers each time. */
function random(seed: number) {
  let state = seed
  const next = (n: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    return (state >>> 8) % n
  }
  const pick = <T>(all: readonly T[]): T => all[next(all.length)] as T
  return { next, pick }
}

const WORDS =
  'a|b c|: |#|x #y|\'|"|\\|[[N]]|{|}|,|- |yes|12|007|2026-12-31|true|~|注意|é|🔥|%|@|*|&|!|`|?|=|<<|---|a: b| '
    .split('|')
    .concat('|')
const VALUES = [
  'draft',
  '"a \\"b\\" c"',
  "'it''s'",
  '5',
  'True',
  '2026-12-31',
  '',
  '[a, "b, c", d]',
  '[]',
  '\n  - a\n  # why\n  - "b"',
  '\n- a',
  '{x: 1}',
  '|\n  a: b\n  # c',
  '[[N]]',
  '&x 1',
]

describe('any change of any property', () => {
  it('touches its own lines only, and says what was asked for', () => {
    const { next, pick } = random(7)
    const word = () =>
      Array.from({ length: 1 + next(4) }, () => pick(WORDS))
        .join('')
        .trim()
    for (let round = 0; round < 6000; round++) {
      const lines = Array.from({ length: 1 + next(5) }, (_, i) => {
        const before = pick(['', '', '# c: d\n', '\n'])
        const comment = pick(['', ' # x', '   # y: z'])
        return `${before}p${i}:${pick([' ', '  '])}${pick(VALUES).replace(/^.*/, line => line + comment)}`
      })
      const doc = docOf(lines.join('\n'))
      const top = topOf(doc)
      expect(top.isSure).toBe(true)
      const at = next(top.properties.length)
      const property = top.properties[at] as Property
      if (property.kind === 'source') continue
      const text = word()
      const has = property.items.length > 0
      const [change, wanted] = ((): [ChangeSpec | null, string[] | string] => {
        const old = property.items.map(item => item.text)
        const index = next(Math.max(1, old.length))
        const item = property.items[index]
        if (property.kind !== 'list')
          return next(4) === 0
            ? [
                write.addItem(doc, property, text),
                [property.value.text, text].slice(
                  property.kind === 'empty' ? 1 : 1
                ),
              ]
            : [write.setValue(doc, property, text), text]
        const op = next(3)
        if (op === 0 && text !== '')
          return [write.addItem(doc, property, text), [...old, text]]
        if (op === 1 && has)
          return [
            write.removeItem(doc, property, index),
            old.filter((_, i) => i !== index),
          ]
        if (item && text !== '')
          return [
            write.setItem(property, item, text),
            old.map((o, i) => (i === index ? text : o)),
          ]
        return [null, old]
      })()
      const now = apply(doc, change)
      const line = `${JSON.stringify(doc.toString())}\n${JSON.stringify(now.toString())}`
      // What is before and behind it is the same, to the byte.
      const tail = doc.length - property.to
      expect(now.sliceString(0, property.from), line).toBe(
        doc.sliceString(0, property.from)
      )
      expect(now.sliceString(now.length - tail), line).toBe(
        doc.sliceString(property.to)
      )
      const read = topOf(now)
      expect(read.isSure, line).toBe(true)
      expect(read.properties.length, line).toBe(top.properties.length)
      const same = read.properties[at] as Property
      if (Array.isArray(wanted)) {
        const said = same.kind === 'list' ? same.items.map(i => i.text) : []
        expect(said, line).toEqual(wanted)
      } else if (same.kind !== 'empty' || wanted !== '')
        expect(same.value.text, line).toBe(wanted)
      read.properties.forEach((other, i) => {
        const was = top.properties[i] as Property
        if (i !== at) expect(other.kind, line).toBe(was.kind)
      })
      // Comments stay, too.
      const notes = (text: string) =>
        text.match(/ # x$| {3}# y: z$|^ *# why$/gm) ?? []
      if (!Array.isArray(wanted) && !text.includes('#'))
        expect(notes(now.toString()), line).toEqual(notes(doc.toString()))
    }
  })
})
