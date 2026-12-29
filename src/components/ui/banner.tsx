/**
 * A notice that stays in a page until it is dealt with: a pale fill in the
 * colour of its status, an icon, the words, and at the end what to do.
 * Follows Banner of Astryx, Meta's design system (MIT).
 */
import { useTranslation } from 'react-i18next'
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { XIcon } from '@/components/marks'
import { cn } from '@/lib/utils'
import { Button } from './button'

const LOOK = {
  info: { icon: InfoIcon, className: 'bg-info-muted', mark: 'text-primary' },
  success: {
    icon: CircleCheckIcon,
    className: 'bg-success-muted',
    mark: 'text-finished',
  },
  warning: {
    icon: TriangleAlertIcon,
    className: 'bg-warning-muted',
    mark: 'text-soon',
  },
  error: {
    icon: CircleAlertIcon,
    className: 'bg-error-muted',
    mark: 'text-destructive',
  },
}

export function Banner({
  status = 'info',
  children,
  action,
  onDismiss,
  className,
}: {
  status?: keyof typeof LOOK
  children: React.ReactNode
  action?: React.ReactNode
  onDismiss?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const { icon: Icon, className: fill, mark } = LOOK[status]
  return (
    <div
      role={status === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex shrink-0 items-start gap-2 rounded-md px-3 py-2 text-ui',
        fill,
        className
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', mark)} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
      {onDismiss && (
        <Button
          size="icon-sm"
          variant="ghost"
          className="-my-1.5 -me-1.5"
          aria-label={t('banner.dismiss')}
          title={t('banner.dismiss')}
          onClick={onDismiss}
        >
          <XIcon />
        </Button>
      )}
    </div>
  )
}
