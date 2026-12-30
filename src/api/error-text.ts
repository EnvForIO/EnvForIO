/**
 * What to show for a failed command, alone or after "Not saved: ". Rust
 * sends the key of a text in `locales/` and the values in it (`errors.rs`),
 * so the error is in the window's language.
 */
import i18n from '@/i18n/config'
import type { Said } from '@/lib/tauri-bindings'

/** The row is gone (deleted): asking again cannot help. */
export const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'type' in error &&
  error.type === 'NotFound'

const isSaid = (error: unknown): error is { said: Said } =>
  typeof error === 'object' && error !== null && 'said' in error

function said({ key, values, words }: Said): string {
  const all: Record<string, string | undefined> = { ...values }
  for (const [name, wordsKey] of Object.entries(words))
    all[name] = wordsKey && i18n.t(wordsKey)
  return i18n.t(key, all)
}

/** TODO: goes with Rust's `Invalid`, whose English starts with a small letter. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function errorText(error: unknown): string {
  if (isNotFound(error)) return i18n.t('save.gone')
  if (isSaid(error)) return said(error.said)
  if (error && typeof error === 'object' && 'message' in error) {
    return sentence(String(error.message))
  }
  return sentence(String(error))
}
