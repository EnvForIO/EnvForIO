import { ChangeSet, Text } from '@codemirror/state'
import { expect, it } from 'vitest'
import { letters } from './letters'

it.each([
  ['draft', 'draft x', 1],
  ['draft', '"draft: "', 2],
  ['"a: b"', 'a: b', 2],
  ['one two', 'one 2', 1],
  ['🔥', '🔦', 1],
  ['aa', 'aaa', 1],
  ['', 'x', 1],
  ['x', '', 1],
  ['x', 'x', 0],
])('%s to %s', (old, now, count) => {
  const doc = Text.of([`[${old}]`])
  const edits = letters(doc, { from: 1, to: 1 + old.length, insert: now })
  expect(edits).toHaveLength(count)
  expect(ChangeSet.of(edits, doc.length).apply(doc).toString()).toBe(`[${now}]`)
  expect(JSON.stringify(edits)).not.toMatch(/\\ud/)
})
