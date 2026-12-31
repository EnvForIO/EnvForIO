/**
 * "Look of the text", from a note's menu: over the note, which changes behind
 * it. `children` is the menu it hangs from.
 */
import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { BackToNormal, NoteTextFields } from './NoteTextFields'

export function LookPopover({
  isOpen,
  onClose,
  children,
}: {
  isOpen: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const anchor = useRef<HTMLSpanElement>(null)
  return (
    <Popover open={isOpen} onOpenChange={open => !open && onClose()}>
      <PopoverAnchor asChild>
        <span ref={anchor} className="inline-flex">
          {children}
        </span>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-label={t('look.textMenu')}
        // Back to the menu it came from, unless the note was clicked.
        onCloseAutoFocus={e => {
          e.preventDefault()
          if (document.activeElement === document.body)
            anchor.current?.querySelector('button')?.focus()
        }}
        className="max-h-(--radix-popover-content-available-height) w-[min(27rem,calc(100vw-1rem))] overflow-y-auto"
      >
        <div className="flex items-baseline">
          <h2 className="text-ui font-medium">{t('look.textMenu')}</h2>
          <BackToNormal />
        </div>
        {/* Closer together than in Settings. */}
        <div className="[&_[data-field]]:gap-x-4 [&_[data-field]]:py-1.5 [&_[data-field]>:first-child]:min-w-24">
          <NoteTextFields />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {t('look.textAll')}
        </p>
      </PopoverContent>
    </Popover>
  )
}
