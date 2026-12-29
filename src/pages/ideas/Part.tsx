/**
 * What the parts of an idea's page are made of: a heading with its count and
 * a + that opens the one line to add with; that line; and "12 older", which
 * unfolds what a long idea has beyond the latest few.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { IconButton } from '@/components/IconButton'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { partId, type AddPart, type PartName } from './parts'

export function Part({
  name,
  title,
  note,
  onAdd,
  children,
}: {
  name: PartName
  title: string
  note?: string // beside the title: how many, how many of them worked
  onAdd?: () => void // a part of AddPart then
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const id = partId(name)
  const addLabel = onAdd && t(`ideas.plus.${name as AddPart}`)
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex min-w-0 scroll-mt-4 flex-col"
    >
      <div className="flex min-h-8 items-center gap-2">
        <h3 id={`${id}-title`}>{title}</h3>
        {note && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {note}
          </span>
        )}
        {onAdd && (
          <Button
            size="icon-sm"
            variant="ghost"
            title={addLabel}
            aria-label={addLabel}
            data-add
            onClick={onAdd}
            // The + itself stands on the column's edge.
            className="ms-auto -me-2 text-muted-foreground"
          >
            <PlusIcon className="size-4" />
          </Button>
        )}
      </div>
      {children}
    </section>
  )
}

/** Runs once a press under way is over: what goes away before that would move
 *  the button being pressed from under the pointer, and the click be lost. */
function afterPress(run: () => void): void {
  const soon = () => setTimeout(run)
  if (document.documentElement.matches(':active'))
    addEventListener('pointerup', soon, { once: true })
  else soon()
}

/**
 * The line to add with. It takes the focus each time `focus` grows (0: it is
 * there for what was typed before), stays for the next one, and goes when it
 * is left empty. Escape leaves it.
 */
export function AddLine({
  focus,
  onEmpty,
  children,
}: {
  focus: number
  onEmpty: () => void
  children: React.ReactNode
}) {
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus > 0) line.current?.querySelector('input')?.focus()
  }, [focus])

  const leave = () =>
    afterPress(() => {
      const at = line.current
      if (!at || at.contains(document.activeElement)) return
      const fields = [...at.querySelectorAll('input')]
      if (fields.every(field => field.value.trim() === '')) onEmpty()
    })

  return (
    <div
      ref={line}
      className="quiet-add relative"
      onBlur={leave}
      onKeyDown={e => {
        // A list open under the line takes it first.
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.preventDefault()
        const add = line.current
          ?.closest('section')
          ?.querySelector<HTMLElement>('[data-add]')
        if (add) add.focus()
        else (e.target as HTMLElement).blur()
      }}
    >
      {children}
    </div>
  )
}

/** What a click unfolds: "12 older", "5 done". */
export function Rest({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      {open && children}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="h-7 self-start rounded-md text-xs text-primary hover:underline"
      >
        {open ? t('papers.showLess') : label}
      </button>
    </>
  )
}

/** Takes a row away. It hangs in the margin, so the ends of all rows line up;
 *  the row around it is `group relative`. */
export function RemoveButton({
  label,
  onClick,
  className,
}: {
  label: string
  onClick: () => void
  className?: string
}) {
  return (
    <IconButton
      label={label}
      onClick={onClick}
      className={cn(
        'absolute! -end-5 top-2.5 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100',
        className
      )}
    >
      <XIcon className="size-3" />
    </IconButton>
  )
}
