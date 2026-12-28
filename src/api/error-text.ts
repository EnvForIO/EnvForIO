/**
 * What to show for a failed command. Rust's messages start with a small
 * letter; here they become a sentence, alone or after "Not saved: ".
 */
import i18n from '@/i18n/config'

/** The row is gone (deleted): asking again cannot help. */
export const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'type' in error &&
  error.type === 'NotFound'

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function errorText(error: unknown): string {
  if (isNotFound(error)) return i18n.t('save.gone')
  if (error && typeof error === 'object' && 'message' in error) {
    return sentence(String(error.message))
  }
  return sentence(String(error))
}
