/**
 * The line between two columns: drag it, or use the arrow keys, to give the
 * column before it (or, with `after`, the one behind it) more or less room.
 * A double click brings the first width back. Nothing shows until the
 * pointer or the keyboard is on it.
 */
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useLayoutStore, WIDTHS, type Column } from '@/store/layout-store'
import { useWidth } from '@/hooks/use-width'

export function Resizer({
  column,
  after = false,
  className,
}: {
  column: Column
  after?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const width = useWidth(column)
  const setWidth = useLayoutStore(state => state.setWidth)
  const [least, most] = WIDTHS[column].limits
  const sign = after ? -1 : 1

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const from = e.clientX
    const line = e.currentTarget
    line.setPointerCapture(e.pointerId)
    const move = (now: PointerEvent) =>
      setWidth(column, width + sign * (now.clientX - from))
    line.addEventListener('pointermove', move)
    line.addEventListener(
      'lostpointercapture',
      () => line.removeEventListener('pointermove', move),
      { once: true }
    )
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('layout.resize')}
      aria-valuenow={width}
      aria-valuemin={least}
      aria-valuemax={most}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={() => setWidth(column, null)}
      onKeyDown={e => {
        const step = { ArrowRight: 16, ArrowLeft: -16 }[e.key]
        if (step === undefined) return
        e.preventDefault()
        setWidth(column, width + sign * step)
      }}
      className={cn(
        'resizer group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize! touch-none outline-none!',
        className
      )}
    >
      <span className="absolute inset-y-0 start-1/2 w-0.5 -translate-x-1/2 rounded-full bg-primary opacity-0 transition-opacity duration-100 group-hover:opacity-60 group-focus-visible:opacity-100 group-active:opacity-100" />
    </div>
  )
}
