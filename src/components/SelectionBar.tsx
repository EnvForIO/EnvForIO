/**
 * What can be done to all that is selected, at the foot of a list and over
 * it, so that no row moves when it comes. It does not take the focus: a press
 * on it leaves that where it was. By keyboard it is one Tab stop, and the
 * arrows go through its buttons. The list has to leave room for it at its
 * end, or it covers the last row for good.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from '@/components/marks'
import { Button } from '@/components/ui/button'

export function SelectionBar({
  said,
  onClear,
  children,
}: {
  said: string // "4 selected"
  onClear: () => void
  children: React.ReactNode // buttons
}) {
  const { t } = useTranslation()
  const bar = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0) // the button Tab goes to

  const buttons = () => [
    ...(bar.current?.querySelectorAll<HTMLElement>('button') ?? []),
  ]
  useLayoutEffect(() => {
    buttons().forEach((button, i) => {
      button.tabIndex = i === at ? 0 : -1
    })
  })

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault()
      return onClear()
    }
    const all = buttons()
    const now = all.findIndex(button => button === document.activeElement)
    const to = {
      ArrowLeft: now - 1,
      ArrowRight: now + 1,
      Home: 0,
      End: all.length - 1,
    }[e.key]
    if (now < 0 || to === undefined) return
    e.preventDefault()
    all[to]?.focus()
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
      <div
        ref={bar}
        role="toolbar"
        data-selection-bar // lifts the messages, see frame.css
        aria-label={said}
        onKeyDown={onKeyDown}
        onFocus={e =>
          setAt(Math.max(0, buttons().indexOf(e.target as HTMLElement)))
        }
        onMouseDown={e => e.preventDefault()}
        className="pointer-events-auto flex max-w-full animate-in items-center rounded-xl bg-popover p-1 text-popover-foreground shadow-md fade-in-0"
      >
        <span
          role="status"
          className="px-2 text-ui whitespace-nowrap text-muted-foreground tabular-nums"
        >
          {said}
        </span>
        {children}
        <Button
          size="icon-sm"
          variant="ghost"
          title={t('selection.clear')}
          keys="Escape"
          onClick={onClear}
        >
          <XIcon />
        </Button>
      </div>
    </div>
  )
}
