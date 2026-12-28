/**
 * What stands in the place of a map: that it is being read, that something
 * went wrong and what to do, or that there is nothing to draw.
 */
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { AppError } from '@/lib/tauri-bindings'
import { problemText } from './problem'

export function MapMessage({
  title,
  text,
  children,
}: {
  title: string
  text: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 px-8 pb-24 text-center">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="max-w-md text-sm text-balance text-muted-foreground">
        {text}
      </p>
      {children}
    </div>
  )
}

export function MapReading() {
  const { t } = useTranslation()
  return (
    // Shown late: a kept map is there before one could read this.
    <div
      role="status"
      className="flex h-full animate-in flex-col items-center justify-center gap-1.5 fill-mode-both px-8 pb-24 text-center delay-300 fade-in"
    >
      <Spinner className="mb-2 size-5 text-muted-foreground motion-reduce:animate-none" />
      <p className="text-base font-semibold">{t('paperMap.reading')}</p>
      <p className="max-w-md text-sm text-balance text-muted-foreground">
        {t('paperMap.readingHint')}
      </p>
    </div>
  )
}

export function MapProblem({
  error,
  onRetry,
}: {
  error: AppError
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="h-full">
      <MapMessage {...problemText(error, t)}>
        <Button size="sm" variant="outline" className="mt-3" onClick={onRetry}>
          {t('paperMap.tryAgain')}
        </Button>
      </MapMessage>
    </div>
  )
}
