/**
 * What the venue decided, in its words: the usual ones to click, or any
 * other typed. Not needed; a second click takes it back.
 */
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export function DecisionField({
  usual,
  elsewhere = [],
  value,
  onChange,
}: {
  usual: readonly string[]
  /** Offered beside this field: no words of the user's. */
  elsewhere?: readonly string[]
  value: string
  onChange: (decision: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-1">
      {usual.map(one => {
        const isOn = value === one
        return (
          <button
            key={one}
            type="button"
            aria-pressed={isOn}
            onClick={() => onChange(isOn ? '' : one)}
            className={cn(
              'h-9 rounded-md px-3 text-ui whitespace-nowrap',
              isOn
                ? 'bg-selected text-selected-text'
                : 'text-primary hover:bg-accent active:bg-pressed'
            )}
          >
            {one}
          </button>
        )
      })}
      <Input
        value={[...usual, ...elsewhere].includes(value) ? '' : value}
        onChange={e => onChange(e.target.value)}
        placeholder={t('submissions.step.ownWords')}
        aria-label={t('submissions.step.ownWords')}
        className="w-44"
      />
    </div>
  )
}
