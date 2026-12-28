import { describe, expect, it } from 'vitest'
import { openNote } from '../test-editor'
import { inlineHtml } from '../preview/inline-dom'
import { noteLanguage } from './language'

const marked = (text: string) => {
  const found: string[] = []
  noteLanguage.language.parser.parse(text).iterate({
    enter: node => {
      if (node.name === 'Highlight') found.push(text.slice(node.from, node.to))
    },
  })
  return found
}

describe('marked text', () => {
  it('is between two pairs of equal signs', () => {
    expect(marked('a ==key **point**== b ==c==')).toEqual([
      '==key **point**==',
      '==c==',
    ])
  })

  it('is not a comparison, a rule, code or a formula', () => {
    for (const text of ['a == b == c', '=====', '`==a==`', '$==a==$', '==a'])
      expect(marked(text), text).toEqual([])
  })

  it('hides its signs, also in a table', () => {
    const { view } = openNote('so ==this== matters')
    const mark = view.dom.querySelector('.note-marked')
    expect(mark?.textContent).toBe('this')
    const cell = document.createElement('p')
    cell.append(inlineHtml('a ==b=='))
    expect(cell.innerHTML).toBe('a <mark>b</mark>')
  })
})
