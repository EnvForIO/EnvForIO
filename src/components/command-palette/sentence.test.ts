import { describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n/config'
import { showLanguage } from '@/i18n/start'
import type { FoundSentence } from '@/lib/tauri-bindings'
import { citation, sourceText } from './sentence'

vi.mock('@/api/error-text', () => ({ errorText: String }))

const t = i18n.t.bind(i18n)

export const found = (change: Partial<FoundSentence>): FoundSentence => ({
  id: 'x',
  kind: 'Paper',
  sentence: [
    { text: 'A single ', hit: false },
    { text: 'threshold', hit: true },
  ],
  before: '',
  after: '',
  title: 'Class thresholds',
  authors: ['Mia Lindqvist', 'Jon Aalto', 'Eva Berg'],
  year: 2024,
  pageLabel: null,
  at: null,
  comment: '',
  library: '',
  isReference: false,
  ideas: [],
  place: { type: 'pdf', pdf: 'P', page: 4, annotation: null },
  ...change,
})

describe('where a sentence is from', () => {
  it('says whose page it is', () => {
    expect(citation(found({}))).toBe(
      '“A single threshold” (Lindqvist et al., 2024, PDF p. 4)'
    )
    expect(citation(found({ kind: 'Highlight', pageLabel: '1203' }))).toBe(
      '“A single threshold” (Lindqvist et al., 2024, p. 1203)'
    )
    const noPage = { type: 'pdf', pdf: 'P', page: null, annotation: null }
    expect(
      citation(found({ authors: [], year: null, place: noPage as never }))
    ).toBe('“A single threshold” (Class thresholds)')
  })

  it('is copied in English, whatever language the interface has', async () => {
    await showLanguage('en-XA')
    expect(citation(found({}))).toBe(
      '“A single threshold” (Lindqvist et al., 2024, PDF p. 4)'
    )
    const idea = { kind: 'Idea', title: '阈值', at: '2026-11-12' } as const
    expect(citation(found(idea))).toBe(
      '“A single threshold” (Idea, 阈值, 2026-11-12)'
    )
    await showLanguage('en')
  })

  it('tells what a paper cites from what it says', () => {
    expect(sourceText(found({ isReference: true }), t)).toBe(
      'Cited in Lindqvist et al., 2024, PDF page 4'
    )
    expect(
      sourceText(found({ kind: 'Idea', title: 'Weights', at: null }), t)
    ).toBe('Idea, Weights')
  })
})
