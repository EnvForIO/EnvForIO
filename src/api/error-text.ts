/**
 * What to show for a failed command.
 */
import i18n from '@/i18n/config'

/** The row is gone (deleted): asking again cannot help. */
export const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'type' in error &&
  error.type === 'NotFound'

export function errorText(error: unknown): string {
  if (isNotFound(error)) return i18n.t('save.gone')
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message)
  }
  return String(error)
}
