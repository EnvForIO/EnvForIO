/** `[` and `]` are the ends of the selection here, written as « and ». */
import { describe, expect, it } from 'vitest'
import { type Kind, looksOf } from './looks'
import { applied, isOn, toggled, toggledFormula, toggledLink } from './toggle'

function split(marked: string) {
  const from = marked.indexOf('«')
  const to = marked.indexOf('»') - 1
  return { text: marked.replace(/[«»]/g, ''), range: { from, to } }
}
const toggle = (marked: string, kind: Kind) => {
  const { text, range } = split(marked)
  const edits = toggled(text, range, kind)
  return edits && applied(text, edits)
}

describe('bold, italic and marked', () => {
  it.each<[string, Kind, string]>([
    ['a «b c» d', 'bold', 'a **b c** d'],
    ['a« b c »d', 'italic', 'a *b c* d'],
    ['a «b» c', 'mark', 'a ==b== c'],
    // Off again, however much of the signs was selected.
    ['a **«b c»** d', 'bold', 'a b c d'],
    ['a «**b c**» d', 'bold', 'a b c d'],
    ['a *«b*» d', 'italic', 'a b d'],
    ['a _«b»_ d', 'italic', 'a b d'],
    // A part of it.
    ['**one «two» three**', 'bold', '**one** two **three**'],
    ['**«one» two**', 'bold', 'one **two**'],
    // More of it.
    ['**one** «two» x', 'bold', '**one** **two** x'],
    ['**one «two** three» x', 'bold', '**one two three** x'],
    ['«a **b** c»', 'bold', '**a b c**'],
    // Beside and across others.
    ['*«a»* b', 'bold', '***a*** b'],
    ['***«a»***', 'bold', '*a*'],
    ['***«a»***', 'italic', '**a**'],
    ['a *b «c* d» e', 'bold', 'a ***b c* d** e'],
    ['«a ==b== c»', 'italic', '*a ==b== c*'],
    // Not into formulas, code and links.
    ['a «b $x_»i$ c', 'bold', 'a **b $x_i$** c'],
    ['a `b «c` d»', 'mark', 'a ==`b c` d=='],
    ['a [[No«te|n»ame]] b', 'bold', 'a **[[Note|name]]** b'],
    [
      'see [the «site»](https://a.b)',
      'bold',
      'see [the **site**](https://a.b)',
    ],
    // Chinese without spaces: Markdown knows no bold there next to a sign.
    ['我们«今天»开会', 'bold', '我们**今天**开会'],
  ])('%s as %s', (marked, kind, wanted) => {
    expect(toggle(marked, kind)).toBe(wanted)
  })

  it('comes back to the same look', () => {
    const texts = [
      'one two three four five',
      'one *two three* four ==five six== $x_i$ [[A|b c]]',
      '**one** two `three four` *five **six** seven*',
    ]
    for (const text of texts)
      for (let from = 0; from < text.length; from++)
        for (let to = from + 1; to <= text.length; to += 3)
          for (const kind of ['bold', 'italic', 'mark'] as const) {
            const edits = toggled(text, { from, to }, kind)
            if (!edits) continue
            const now = applied(text, edits)
            const said = (value: string) =>
              looksOf(value)
                .letters.map(l => l.letter)
                .join('')
            expect(said(now), `${text} ${from} ${to} ${kind}`).toBe(said(text))
          }
  })

  it('says what is on', () => {
    const { text, range } = split('a **«b c»** d')
    expect(isOn(looksOf(text), range, 'bold')).toBe(true)
    expect(isOn(looksOf(text), range, 'italic')).toBe(false)
  })
})

it('makes a formula of a text and a text of a formula', () => {
  const formula = (marked: string) => {
    const { text, range } = split(marked)
    const edits = toggledFormula(text, range)
    return edits && applied(text, edits)
  }
  expect(formula('so «x_i» holds')).toBe('so $x_i$ holds')
  expect(formula('so $«x_i»$ holds')).toBe('so x_i holds')
  expect(formula('so «**x** + $y$» holds')).toBe('so $x + y$ holds')
  expect(formula('so «x»5')).toBeNull()
})

it('links a text and takes the link away', () => {
  const link = (marked: string, target: string | null) => {
    const { text, range } = split(marked)
    const edits = toggledLink(text, range, target)
    return edits && applied(text, edits)
  }
  expect(link('see «the method» now', 'Method')).toBe(
    'see [[Method|the method]] now'
  )
  expect(link('see «Method» now', 'Method')).toBe('see [[Method]] now')
  expect(link('see **«Me»thod** now', 'Method')).toBe(
    'see **[[Method|Me]]thod** now'
  )
  expect(link('see [[Method|«the» method]] now', null)).toBe(
    'see the method now'
  )
  expect(link('see [a «b»](https://a.b) now', null)).toBe('see a b now')
})
