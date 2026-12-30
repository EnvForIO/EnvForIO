/**
 * The files in `locales/` against each other and against the code: every
 * language says the same things, with the same values in them.
 */
import { describe, expect, it } from 'vitest'
import en from '../../locales/en.json'
import list from '../../locales/languages.json'
import { pseudo } from './pseudo'

const english: Record<string, string> = en
const files = import.meta.glob<Record<string, string>>(
  ['../../locales/*.json', '!**/en.json', '!**/languages.json'],
  { import: 'default', eager: true }
)

const PLURAL = /_(zero|one|two|few|many|other)$/
const values = (text: string) =>
  [...new Set(text.match(/\{\{.*?\}\}|<\/?\w+\/?>/g) ?? [])].sort()

/** What a language has to have: of a plural only the forms it knows. */
function wanted(tag: string): string[] {
  const forms = new Intl.PluralRules(tag).resolvedOptions().pluralCategories
  const isPlural = (key: string) =>
    PLURAL.test(key) && key.replace(PLURAL, '_other') in english
  return Object.keys(english).filter(key => {
    const form = PLURAL.exec(key)?.[1]
    if (!isPlural(key) || form === 'zero') return true
    return (forms as string[]).includes(form ?? '')
  })
}

describe('locales', () => {
  it('has a file for every listed language, and no other', () => {
    const tags = Object.keys(files).map(path => path.slice(14, -5))
    expect([...tags, 'en'].sort()).toEqual(Object.keys(list).sort())
  })

  for (const [tag, { ready }] of Object.entries(list)) {
    if (tag === 'en') continue
    const texts = files[`../../locales/${tag}.json`] ?? {}

    it(`${tag} has no text that English has not, and the same values`, () => {
      const known = wanted(tag)
      expect(Object.keys(texts).filter(key => !known.includes(key))).toEqual([])
      for (const [key, text] of Object.entries(texts)) {
        const all = values(english[key] ?? '')
        // One that says "1" in English may show the number.
        const missing = all.filter(value => !text.includes(value))
        const extra = values(text).filter(
          value =>
            !all.includes(value) && !(PLURAL.test(key) && value === '{{count}}')
        )
        expect([key, missing, extra]).toEqual([key, [], []])
        expect(text.trim(), key).not.toBe('')
      }
    })

    // Before a language is offered it has to have them all.
    it.runIf(ready)(`${tag} is complete`, () => {
      expect(wanted(tag).filter(key => !(key in texts))).toEqual([])
    })
  }

  it('keeps the values in the made-up language', () => {
    for (const [key, text] of Object.entries(pseudo(english)))
      expect([key, values(text)]).toEqual([key, values(english[key] ?? '')])
  })
})

// ---------------------------------------------------------------------------
// Rust names texts by their keys

const rust = import.meta.glob<string>('../../src-tauri/src/**/*.rs', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const codeIn = (folder: string) =>
  Object.entries(rust)
    .filter(([path]) => path.includes(`/src-tauri/src/${folder}`))
    .map(([, code]) => code)
    .join('\n')

it('has every text that Rust names, and none that it does not', () => {
  const code = codeIn('')
  const named = new Set(
    [...code.matchAll(/"((?:error|rescue|reminder|undone)\.[\w.]+)"/g)].map(
      match => match[1]
    )
  )
  const ours = Object.keys(english).filter(key =>
    /^(error|rescue|reminder|undone)\./.test(key)
  )
  expect(ours.sort()).toEqual([...named].sort())
})

it('has a name for every change that can be undone', () => {
  const code = codeIn('api/')
  const calls =
    /\b(?:changing\w*|removing\w*|making\w*|adding\w*)\(\s*(?:&?state,\s*)?"([^"]+)"/g
  const labels = [...code.matchAll(calls)].map(match => match[1])
  expect(labels.length).toBeGreaterThan(20)
  expect(labels.filter(label => !(`undo.what.${label}` in english))).toEqual([])
})
