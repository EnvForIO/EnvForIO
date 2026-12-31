import { render, screen, waitFor } from '@testing-library/react'
import { beforeAll, expect, it } from 'vitest'
import type { PagePart } from '@/lib/tauri-bindings'
import { MarkedNote } from './NoteEditor'
import './test-parser'

// Loading CodeMirror can take longer than a query waits.
beforeAll(async () => {
  await import('./Marked')
}, 30_000)

const draw = async (parts: PagePart[]) => {
  const { container } = render(<MarkedNote parts={parts} imageUrl={p => p} />)
  await waitFor(() =>
    expect(container.querySelector('.note-reading')).not.toBeNull()
  )
  return container
}
const texts = (box: HTMLElement, tag: string) =>
  [...box.querySelectorAll(tag)].map(e =>
    e.textContent?.replaceAll('\u2009', '')
  )

it('marks the old and the new words in the drawn note', async () => {
  const box = await draw([
    {
      type: 'Text',
      pieces: [
        { how: 'Same', text: '# Limits\n\nIt is ' },
        { how: 'Removed', text: '**very good**' },
        { how: 'Added', text: '**quite good**' },
        { how: 'Same', text: ' now.' },
      ],
    },
  ])
  expect(texts(box, 'del')).toEqual(['very good']) // without its stars
  expect(texts(box, 'ins')).toEqual(['quite good'])
  expect(box).toHaveTextContent('Limits')
})

it('marks cells, and blocks that are new as a whole', async () => {
  const same = (text: string) => [{ how: 'Same' as const, text }]
  const box = await draw([
    {
      type: 'Table',
      align: ['start', 'end'],
      rows: [
        [same('Way'), same('Score')],
        [
          same('Ours'),
          [
            { how: 'Removed', text: '69.7' },
            { how: 'Added', text: '**70.8**' },
          ],
        ],
      ],
    },
    { type: 'Block', how: 'Added', text: '```py\na = 1\n```' },
  ])
  expect(screen.getByRole('columnheader', { name: 'Way' })).toBeVisible()
  expect(texts(box, 'td')).toEqual(['Ours', '69.7 70.8'])
  expect(texts(box, 'td ins strong')).toEqual(['70.8'])
  expect(box.querySelector('ins.note-part-marked')).toHaveTextContent('a = 1')
})

it('draws a formula of a paper with the commands of another part', async () => {
  const formula = '\\begin{align}\n\\a \\label{x} \\\\\n\\end{align}'
  const box = await draw([
    {
      type: 'Text',
      pieces: [{ how: 'Same', text: '\\newcommand{\\a}{q}\n\n\\eqref{x}' }],
    },
    { type: 'Block', how: 'Added', text: formula },
  ])
  expect(box.querySelector('ins .katex-html')?.textContent).toContain('q')
  // A part of the note does not know its numbers.
  expect(box.querySelector('.katex-tag, .eqn-num')).toBeNull()
  expect(box.querySelector('.note-cited')?.textContent).toBe('x')
})
