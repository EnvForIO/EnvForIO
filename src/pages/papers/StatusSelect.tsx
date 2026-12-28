/** The reading status as a drop-down: of one paper, or for several at once. */
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { ColorOption } from '@/components/PropertyRow'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ReadingStatus } from '@/lib/tauri-bindings'
import { READING_COLOR, READING_STATUSES } from './format'
import { useHasKeys } from './use-paper-keys'

const NONE = 'none' // an item cannot have '' as its value

export function StatusSelect({
  status,
  onPick,
  placeholder,
  canClear,
  className,
}: {
  status: ReadingStatus | null
  onPick: (status: ReadingStatus | null) => void
  placeholder: string
  canClear: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const hasKeys = useHasKeys()
  return (
    <Select
      value={status ?? ''} // '' shows the placeholder
      onValueChange={v => {
        // Radix also calls this with '' when the value is taken away.
        if (v !== '') onPick(v === NONE ? null : (v as ReadingStatus))
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={t('papers.statusLabel')}
        title={hasKeys ? t('library.key.status') : undefined}
        className={cn('data-[placeholder]:text-primary', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {READING_STATUSES.map(s => (
          <SelectItem key={s} value={s}>
            <ColorOption
              color={READING_COLOR[s]}
              label={t(`papers.status.${s}`)}
            />
          </SelectItem>
        ))}
        {canClear && (
          <SelectItem value={NONE}>{t('library.noStatus')}</SelectItem>
        )}
      </SelectContent>
    </Select>
  )
}
