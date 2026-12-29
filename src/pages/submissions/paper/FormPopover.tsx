/**
 * A popover with a form and its button: only that and Enter save. A click
 * outside closes it and keeps what was typed for the next opening; Escape
 * drops it. That click only closes: it presses nothing under it, which could
 * be the button that marks a letter as sent. (One with numbers only saves on leaving: `NumbersFact`.)
 */
import { useState } from 'react'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface FormOf<Draft> {
  draft: Draft | null // what was typed before; null: nothing
  keep: (draft: Draft) => void
  close: () => void // saved, or done with otherwise
}

export function FormPopover<Draft>({
  isOpen,
  onOpen,
  trigger,
  isBeside = false,
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof PopoverContent>,
  'children' | 'onEscapeKeyDown'
> & {
  isOpen: boolean
  onOpen: (isOpen: boolean) => void
  trigger: React.ReactElement // a button
  isBeside?: boolean // at the end of the column the button is in
  children: (form: FormOf<Draft>) => React.ReactNode
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  return (
    <Popover open={isOpen} onOpenChange={onOpen} modal>
      {isBeside ? (
        <PopoverAnchor>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        </PopoverAnchor>
      ) : (
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      )}
      <PopoverContent
        align="end"
        collisionPadding={8}
        // In a low window it scrolls by itself: every field can be reached.
        className={cn(
          'max-h-(--radix-popover-content-available-height) w-88 overflow-y-auto p-4',
          className
        )}
        onEscapeKeyDown={() => setDraft(null)}
        {...props}
      >
        {children({
          draft,
          // While it closes its fields can still say what they read.
          keep: to => isOpen && setDraft(to),
          close: () => {
            setDraft(null)
            onOpen(false)
          },
        })}
      </PopoverContent>
    </Popover>
  )
}
