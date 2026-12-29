/**
 * Copies one value and says so where it was clicked: the icon turns into a
 * check for two seconds, in the same place and size. With children, the value
 * itself is the button and the check takes its place for that time. A click
 * on it is none on the row around it.
 */
import { useTranslation } from 'react-i18next'
import { CopyIcon } from 'lucide-react'
import { CheckIcon } from '@/components/marks'
import { IconButton } from '@/components/IconButton'
import { useCopy } from '@/hooks/use-copy'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'

export function CopyButton({
  value,
  label,
  className,
  children,
}: {
  value: string // copied as it is
  label: string // "Copy DOI"
  className?: string
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const { copy, isCopied } = useCopy()
  const props = {
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation()
      void copy(value)
    },
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
    },
    // A value that shows as something else, such as a script, is told here.
    ...tip(
      isCopied
        ? t('copy.done')
        : children === undefined
          ? label
          : `${label} ${value}`
    ),
  }
  return (
    <>
      {children === undefined ? (
        <IconButton
          label={label}
          {...props}
          className={cn(
            'shrink-0 text-muted-foreground hover:text-foreground',
            className,
            // Also where it only shows while the row is pointed at.
            isCopied && 'opacity-100'
          )}
        >
          {isCopied ? (
            <CheckIcon className="size-3.5" />
          ) : (
            <CopyIcon className="size-3.5" />
          )}
        </IconButton>
      ) : (
        <button
          type="button"
          aria-label={`${label} ${value}`}
          {...props}
          className={cn(
            'grid cursor-pointer place-items-center rounded-sm *:col-start-1 *:row-start-1 hover:underline',
            className
          )}
        >
          <span className={cn('min-w-0', isCopied && 'invisible')}>
            {children}
          </span>
          {isCopied && <CheckIcon className="size-3" />}
        </button>
      )}
      <span role="status" className="sr-only">
        {isCopied && t('copy.done')}
      </span>
    </>
  )
}
