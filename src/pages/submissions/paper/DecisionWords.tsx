/** What a venue decided, in its own words: the usual ones as chips, and a
 *  field for any other. */
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { DECISIONS } from '../dates'
import type { Decided } from './decided'

export function DecisionWords({
  kind,
  value,
  onChange,
  autoFocus,
}: {
  kind: Decided | null // null: any
  value: string
  onChange: (words: string) => void
  autoFocus?: boolean
}) {
  const { t } = useTranslation()
  const usual: readonly string[] = kind
    ? DECISIONS[kind]
    : Object.values(DECISIONS).flat()
  return (
    <div className="flex flex-col gap-2">
      <Input
        autoFocus={autoFocus}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={t('submissions.paper.decisionPlaceholder')}
        aria-label={t('submissions.paper.decisionWords')}
        className="h-8"
      />
      <div className="-mx-1 flex flex-wrap">
        {usual.map(words => (
          <button
            key={words}
            type="button"
            aria-pressed={value === words}
            onClick={() => onChange(value === words ? '' : words)}
            className={cn(
              'h-7 rounded-md px-2 text-xs',
              value === words
                ? 'bg-selected font-medium text-selected-text'
                : 'text-primary hover:bg-accent'
            )}
          >
            {words}
          </button>
        ))}
      </div>
    </div>
  )
}
