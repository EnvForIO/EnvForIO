/**
 * What to show for a failed command, alone or after "Not saved: ". Rust
 * sends the key of a text in `locales/` and the values in it (`errors.rs`),
 * so the error is in the window's language.
 */
import i18n from '@/i18n/config'
import { dayOfYear, parseDate } from '@/lib/day-label'
import type { Said } from '@/lib/tauri-bindings'

/** The row is gone (deleted): asking again cannot help. */
export const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'type' in error &&
  error.type === 'NotFound'

const isSaid = (error: unknown): error is { said: Said } =>
  typeof error === 'object' && error !== null && 'said' in error

/** Rust's error with this text. */
export const isError = (error: unknown, key: string): boolean =>
  isSaid(error) && error.said.key === key

/** A text that Rust names. */
export function saidText({ key, values, words, days }: Said): string {
  const all: Record<string, string | undefined> = { ...values }
  for (const [name, one] of Object.entries(words))
    all[name] = one && saidText(one)
  for (const [name, day] of Object.entries(days ?? {}))
    all[name] = day && dayOfYear(parseDate(day), new Date())
  return i18n.t(key, all)
}

/** For English that is no text of ours: an error that an older version saved
 *  (`Invalid`), or one of the web view. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function errorText(error: unknown): string {
  if (isNotFound(error)) return i18n.t('save.gone')
  if (isSaid(error)) return saidText(error.said)
  if (error && typeof error === 'object' && 'message' in error) {
    return sentence(String(error.message))
  }
  return sentence(String(error))
}
