/**
 * What changed between two versions, in a line: "12 words added, 3 words
 * taken out, 2 table cells changed". These are facts beside each other, each
 * with a text of its own, and no sentence; the commonest come first.
 */
import type { TFunction } from 'i18next'
import type { Summary } from '@/lib/tauri-bindings'

const PARTS = [
  'wordsAdded',
  'wordsRemoved',
  'columnsAdded',
  'columnsRemoved',
  'tablesAdded',
  'tablesRemoved',
  'rows',
  'cells',
  'formulas',
  'code',
] as const satisfies readonly (keyof Summary)[]

export function summaryText(summary: Summary, t: TFunction): string {
  const parts = PARTS.filter(part => summary[part] > 0).map(part =>
    t(`noteHistory.summary.${part}`, { count: summary[part] })
  )
  if (parts.length === 0) return t('noteHistory.summary.marks')
  return parts.join(t('noteHistory.summary.and')) // TODO: inRow of i18n/words
}
