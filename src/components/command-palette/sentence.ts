/**
 * How a found sentence names where it is from, in a row and in a citation.
 * A highlight knows the page as printed. Otherwise only the page of the file
 * is known, which in a journal is another number: then it says so.
 * A copied citation goes into a paper or a mail: it is English in every
 * language of the interface.
 */
import type { TFunction } from 'i18next'
import { toast } from 'sonner'
import { copyText } from '@/lib/copy'
import { daysBetween, shortDay } from '@/lib/day-label'
import type { FoundSentence } from '@/lib/tauri-bindings'
import { authorsShort } from '@/pages/papers/format'
import i18n from '@/i18n/config'

/** With the comma of `t`: a citation has the English one. */
const joined = (t: TFunction, ...parts: (string | number | null)[]): string =>
  parts.filter(Boolean).join(t('list.separator'))

/** "Lindqvist et al., 2024", or the title where nobody is named. */
export const whoAndWhen = (s: FoundSentence, t: TFunction): string =>
  joined(t, authorsShort(s.authors) || s.title || t('library.untitled'), s.year)

const filePage = (s: FoundSentence) =>
  s.place.type === 'pdf' ? s.place.page : null

/** "page 1203", "PDF page 4", or nothing. */
export function pageText(s: FoundSentence, t: TFunction): string {
  if (s.pageLabel) return t('sentences.page', { page: s.pageLabel })
  const page = filePage(s)
  return page === null ? '' : t('sentences.filePage', { page })
}

/** "Nov 12", or "today" as it reads within a line. */
function day(at: string, t: TFunction): string {
  const date = new Date(at.length === 10 ? `${at}T00:00` : at)
  const today = new Date()
  return daysBetween(today, date) === 0
    ? t('sentences.today')
    : shortDay(date, today)
}

/** The line under a sentence. */
export function sourceText(
  s: FoundSentence,
  t: TFunction,
  dayOf = day
): string {
  const where = joined(t, whoAndWhen(s, t), pageText(s, t))
  switch (s.kind) {
    case 'Highlight':
      return s.at
        ? t('sentences.highlighted', { where, on: dayOf(s.at, t) })
        : where
    case 'Comment':
      return t('sentences.commentOn', { where })
    case 'Paper':
      if (s.isReference) return t('sentences.reference', { where })
      return where
    case 'ReadingNotes':
      return t('sentences.readingNotes', { where })
    case 'Note':
      return t('sentences.note', { title: s.title })
    case 'Idea':
      return joined(
        t,
        t('sentences.idea', { title: s.title }),
        s.at ? dayOf(s.at, t) : ''
      )
    case 'Run':
      return joined(
        t,
        t('sentences.run', { name: s.title }),
        s.at ? dayOf(s.at, t) : ''
      )
    case 'Submission':
      return t('sentences.submission', { title: s.title })
  }
}

export const sentenceText = (s: FoundSentence) =>
  s.sentence.map(part => part.text).join('')

/** The sentence in quotation marks, and where it is from in brackets. */
export function citation(s: FoundSentence): string {
  const t = i18n.getFixedT('en')
  // "2026-11-12", as "today" is wrong tomorrow.
  let source = sourceText(s, t, at => at.slice(0, 10))
  if (s.kind === 'Highlight' || s.kind === 'Paper') {
    const page = filePage(s)
    const at = s.pageLabel
      ? `p. ${s.pageLabel}`
      : page !== null
        ? `PDF p. ${page}`
        : ''
    source = joined(t, whoAndWhen(s, t), at)
  }
  return `“${sentenceText(s)}” (${source})`
}

export async function copyCitation(s: FoundSentence, t: TFunction) {
  if (await copyText(citation(s))) toast.success(t('sentences.copied'))
}
