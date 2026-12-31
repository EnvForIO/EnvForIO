import { expect, it } from 'vitest'
import cases from '../../../../src-tauri/src/domain/notes/heading_cases.json'
import { noteLanguage } from '../markdown/language'
import { findHeading, headingsIn, linkToHeading } from './find'

it.each(cases)(
  'finds the headings of case %#',
  ({ text, headings, found, links }) => {
    const all = headingsIn(text, noteLanguage.language.parser.parse(text))
    const written = all.map(h => `${'#'.repeat(h.level)} ${h.words}`)
    expect(written).toEqual(headings)
    for (const [link, index] of found as [string, number | null][])
      expect([link, findHeading(all, link)]).toEqual([link, index ?? -1])
    expect(all.map((_, i) => linkToHeading(all, i))).toEqual(links)
    for (const { from, to } of all) expect(text.slice(from, to)).toMatch(/^#/)
  }
)
