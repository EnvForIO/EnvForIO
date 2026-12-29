/// <reference types="vite/client" />
/**
 * Every event Rust can write has words: the names are read from its source,
 * so that a new one without them fails here and not on the user's page.
 */
import { expect, it } from 'vitest'
import en from '../../../../locales/en.json'
import { SENT } from './timeline'

const FILES = import.meta.glob<string>(
  '../../../../src-tauri/src/service/submissions/*.rs',
  { query: '?raw', import: 'default', eager: true }
)

function namesInRust(): string[] {
  const source = Object.values(FILES).join('\n')
  const all = (pattern: RegExp) =>
    [...source.matchAll(pattern)].map(([, name = '']) => name)
  const constants = new Map(
    [...source.matchAll(/const ([A-Z_]+): &str = "([A-Z]\w+)";/g)].map(
      ([, key = '', name = '']): [string, string] => [key, name]
    )
  )
  const steps = all(/Step::\w+(?: \{[^}]*\})? => "(\w+)"/g)
  // What is given to `event`, by its name or as a constant.
  const given = all(/\bevent\(([^;]*?)\)/g).flatMap(args => [
    ...[...args.matchAll(/"([A-Z]\w+)"/g)].map(([, name = '']) => name),
    ...[...args.matchAll(/\b([A-Z][A-Z_]+)\b/g)].flatMap(
      ([, key = '']) => constants.get(key) ?? []
    ),
  ])
  return [...new Set([...steps, ...given])]
}

it('has words for every event', () => {
  const names = namesInRust()
  // So that a change over there cannot make this test look at nothing.
  expect(names).toEqual(
    expect.arrayContaining(['Submitted', 'DueAt', 'ScoreChanged', 'Accepted'])
  )
  expect(names.length).toBeGreaterThanOrEqual(17)
  const words = Object.keys(en)
  expect(
    names.filter(
      name =>
        !words.includes(`submissions.paper.event.${name}`) &&
        // What was sent is called as its date is.
        !words.includes(`submissions.paper.sent.${SENT[name]}.Journal`)
    )
  ).toEqual([])
})
