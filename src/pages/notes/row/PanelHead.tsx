/**
 * The top of a block of the row: its title, or its name in small once the
 * title in its text is scrolled away, then what can be done with it.
 */
import { useTranslation } from 'react-i18next'
import { XIcon } from '@/components/marks'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function PanelHead({
  ref,
  name,
  isScrolled,
  onClose,
  tools,
  children,
}: {
  ref?: React.Ref<HTMLElement>
  name: string
  isScrolled: boolean
  /** Without it there is no cross: the only one of the row. */
  onClose?: (() => void) | undefined
  tools?: React.ReactNode
  /** The title, if the text does not begin with it. */
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <header
      ref={ref}
      className="row-head"
      data-line={isScrolled || undefined}
      data-title={children ? '' : undefined}
    >
      {children || (
        <p
          aria-hidden
          className={cn(
            'min-w-0 truncate ps-(--page-pad) pt-2 text-ui font-medium transition-opacity duration-100',
            !isScrolled && 'opacity-0'
          )}
        >
          {name}
        </p>
      )}
      <div className={cn('row-head-tools', children ? 'pt-4' : 'pt-1')}>
        {tools}
        {onClose && (
          <Button
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground"
            aria-label={t('notes.row.close', { name })}
            title={t('notes.row.closeShort')}
            onClick={onClose}
          >
            <XIcon className="size-3" />
          </Button>
        )}
      </div>
    </header>
  )
}
