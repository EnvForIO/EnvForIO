/**
 * A text on the page that is saved while it is written: when the typing
 * rests, when the cursor leaves and when the field goes away. What could not
 * be saved stays in it, and the message about it can try again
 * (`api/saves.ts`). While the cursor is in it the field keeps what was typed,
 * so a save that takes a space off the end does not take it from under the
 * cursor.
 */
import { useEffect, useEffectEvent, useRef } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { isEnter } from '@/lib/keys'

const REST = 800 // ms without typing

export function SavedText({
  saved,
  onSave,
  onTyped,
  onLeave,
  isLine = false,
  ...props
}: Omit<
  React.ComponentProps<'textarea'>,
  'value' | 'onChange' | 'onBlur' | 'onFocus'
> & {
  saved: string
  onSave: (text: string) => Promise<boolean>
  onTyped?: (text: string) => void // at once, before it is saved
  onLeave?: () => void
  isLine?: boolean // one line of text, which may wrap
}) {
  const isIn = useRef(false)
  const draft = useDraft(
    saved,
    async text => (await onSave(text)) && !isIn.current
  )

  const save = useEffectEvent(draft.commit)
  useEffect(() => {
    const rest = setTimeout(() => save(), REST)
    return () => clearTimeout(rest)
  }, [draft.value])

  return (
    <Textarea
      rows={1}
      {...props}
      value={draft.value}
      onChange={e => {
        const typed = e.target.value
        const text = isLine ? typed.replace(/\s*\n\s*/g, ' ') : typed
        onTyped?.(text)
        draft.change(text)
      }}
      onFocus={() => (isIn.current = true)}
      onBlur={() => {
        isIn.current = false
        draft.commit()
        onLeave?.()
      }}
      onKeyDown={e => {
        props.onKeyDown?.(e)
        if (!isLine || !isEnter(e)) return
        e.preventDefault()
        e.currentTarget.blur()
      }}
    />
  )
}
