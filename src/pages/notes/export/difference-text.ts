/** What to say of something that is not in the file as it is in the note. */
import i18n from '@/i18n/config'
import { inRow } from '@/i18n/words'
import type { Difference } from '@/lib/tauri-bindings'

export function differenceText({ kind, count, words }: Difference): string {
  // Rust names the first few.
  const isAll = words.length < 5 || words.length >= count
  return i18n.t(`noteExport.different.${kind}`, {
    count,
    words: inRow(...words, !isAll && '…'),
  })
}
