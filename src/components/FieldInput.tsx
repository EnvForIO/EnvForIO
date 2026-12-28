/**
 * An `Input` for a `Field` (`useDraft`, `useField`): Enter and leaving it
 * commit, Escape brings back what is saved, and what is wrong stands under
 * it. For an estimate (`isMinutes`) Up and Down change it by 15 minutes, with
 * Shift by an hour. When saving takes long, a sign at its end says so.
 */
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { FieldNote } from '@/components/FieldNote'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { inputProps, stepOnArrows, type Field } from '@/hooks/use-field'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'

export function FieldInput({
  field,
  isMinutes = false,
  boxClassName,
  noteClassName,
  ...props
}: Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'onBlur'> & {
  field: Field
  isMinutes?: boolean
  boxClassName?: string // around the input and its note
  noteClassName?: string
}) {
  const { t } = useTranslation()
  const noteId = useId()
  const isDone = useRef(false) // Enter has committed it already

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    props.onKeyDown?.(e)
    if (e.defaultPrevented) return
    if (isEnter(e)) {
      isDone.current = true
      // A wrong text keeps the cursor, to be corrected.
      if (field.commit()) e.currentTarget.blur()
      isDone.current = false
      return
    }
    // Only the text; the pane or dialog around it closes on the next one.
    if (e.key === 'Escape' && !e.nativeEvent.isComposing && field.revert())
      return e.preventDefault()
    if (isMinutes) stepOnArrows(e, field)
  }

  return (
    <div className={cn('flex w-full min-w-0 flex-col', boxClassName)}>
      <div className="relative flex">
        <Input
          {...props}
          {...inputProps(field, noteId)}
          onBlur={() => isDone.current || field.commit()}
          onKeyDown={onKeyDown}
        />
        {field.isSaving && (
          // Comes late enough that a quick save shows nothing.
          <span className="absolute inset-y-0 end-2 flex animate-in items-center fade-in-0 fill-mode-backwards delay-400">
            <Spinner className="size-3.5 text-muted-foreground" />
          </span>
        )}
      </div>
      <FieldNote id={noteId} className={noteClassName}>
        {field.problem && t(field.problem)}
      </FieldNote>
    </div>
  )
}
