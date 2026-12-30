/**
 * Draws its children anew when the language changes. Days, durations and
 * lists are worded outside of components (`lib/day-label.ts`), so React does
 * not see that they changed.
 */
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function LanguageRoot({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation()
  return <Fragment key={i18n.language}>{children}</Fragment>
}
