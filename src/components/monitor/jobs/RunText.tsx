/**
 * One line of the user's own words on a run: what it is to test, what it
 * showed. It wraps, but stays one line of text. Saved on Enter, when it
 * loses the focus, and when its row goes away under the user's hands (a job
 * that ends moves to another list); Escape takes back what was typed.
 */
import { useEffect, useRef } from 'react'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'

const read = (field: HTMLTextAreaElement) =>
  field.value.replace(/\s*\n\s*/g, ' ').trim()

export function RunText({
  id,
  value,
  placeholder,
  label = placeholder,
  onSave,
  onEnter,
  autoFocus,
  disabled,
  className,
}: {
  id?: string
  value: string
  placeholder: string
  label?: string // for screen readers
  onSave: (text: string) => Promise<unknown>
  onEnter?: (text: string) => Promise<unknown> // instead of saving
  autoFocus?: boolean
  disabled?: boolean
  className?: string
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const saved = useRef(value)
  const latest = useRef(onSave)

  useEffect(() => {
    latest.current = onSave
  }, [onSave])

  // Changed elsewhere: shown unless it is being edited here.
  useEffect(() => {
    if (!field.current || field.current === document.activeElement) return
    field.current.value = value
    saved.current = value
  }, [value])

  const send = (
    text: string,
    run: (text: string) => Promise<unknown>,
    evenIfSame = false
  ) => {
    const before = saved.current
    if (text === before && !evenIfSame) return
    saved.current = text
    run(text).catch(() => {
      saved.current = before // not saved after all: the next try counts
    })
  }

  useEffect(() => {
    const own = field.current
    return () => {
      if (own) send(read(own), latest.current)
    }
  }, [])

  return (
    <textarea
      ref={field}
      id={id}
      rows={1}
      defaultValue={value}
      placeholder={placeholder}
      aria-label={label}
      autoFocus={autoFocus}
      disabled={disabled}
      onBlur={e => send(read(e.currentTarget), onSave)}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.currentTarget.value = saved.current
          e.currentTarget.blur()
        }
        if (!isEnter(e)) return
        e.preventDefault()
        if (onEnter) send(read(e.currentTarget), onEnter, true)
        else e.currentTarget.blur()
      }}
      className={cn(
        'block field-sizing-content w-full resize-none rounded-md border border-transparent bg-transparent px-[7px] py-1 text-sm outline-none placeholder:text-muted-foreground hover:border-input focus:border-ring',
        className
      )}
    />
  )
}
