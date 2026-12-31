import { expect, it } from 'vitest'
import { countable, countWords } from './count'

const count = (text: string) => countWords(countable(text))

it('counts what stands between spaces', () => {
  expect(count('The state-of-the-art model, 71.8 % - at 3.5e-4.')).toBe(6)
  expect(count("don't stop")).toBe(2)
})

it('counts Chinese and Japanese in characters, as Word does', () => {
  expect(count('我们用 Dice 评估。')).toBe(7) // the point counts too
  expect(count('モデルの性能')).toBe(6)
  expect(count('대규모 언어 모델')).toBe(3)
})

it('leaves out what is no text', () => {
  const text = [
    '---',
    'tags: a b c',
    '---',
    '# Two words',
    '```python',
    'x = 1',
    '```',
    'one $a + b$ two [the paper](https://example.org/a_b) [[Folder/Note|label]]',
    '$$',
    'x',
    '$$ {#eq:a}',
    'said [@rivera2025silence, p. 4] here[^1] and @li2020 too',
    '![[picture one.png]]',
    '| a | b |',
    '|---|:-:|',
    '| c d | |',
    '- [ ] to do',
    '1. first',
    '',
    '[^1]: a footnote',
  ].join('\n')
  // two words | one two the paper label | said here and too | a b c d |
  // to do | first | a footnote
  expect(count(text)).toBe(2 + 5 + 4 + 4 + 2 + 1 + 2)
})

it('counts words in code within a sentence, and marked letters as one', () => {
  expect(count('run `train.py` **no**w, a ==b== *c*')).toBe(6)
})

it('counts a part of the text by what is around it', () => {
  const text = 'a\n```\nb c\n```\nd e'
  const clean = countable(text)
  expect(clean).toHaveLength(text.length)
  expect(countWords(clean.slice(2, 13))).toBe(0)
  expect(countWords(clean.slice(0))).toBe(3)
})

it('takes LaTeX for a formula, and words in brackets for words', () => {
  expect(count('a\n\\begin{align}\nx &= y \\\\\n\nz\n\\end{align}\nb')).toBe(2)
  expect(count('a \\(x = y\\) b \\[sic\\] c')).toBe(4)
  expect(count('a\n\\[\nx = y\n\\]\nb')).toBe(2)
  expect(count('\\newcommand{\\R}{\\mathbb{R}} % reals\na')).toBe(2)
  expect(count('---\nTwo words\n---\na')).toBe(3)
  expect(count('---\r\ntitle: x y\r\n---\r\na')).toBe(1)
})

it('is quick in a long note', () => {
  const text = 'Some words, **bold** and $x$ [[a|b]] 模型 `c`.\n\n'.repeat(4000)
  const start = performance.now()
  count(text)
  expect(performance.now() - start).toBeLessThan(500)
})
