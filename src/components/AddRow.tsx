/**
 * The one "add" row: type a title and press Enter. Used above or below every
 * list that takes new items (tasks, ideas, papers, modules, board cards), so
 * they share one height, fill and focus ring. Extra fields, such as an
 * estimate, go in as children.
 */
import { PlusIcon } from 'lucide-react'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'

export function AddRow({
  value,
  onChange,
  onAdd,
  placeholder,
  icon,
  className,
  children,
}: {
  value: string
  onChange: (value: string) => void
  onAdd: () => void
  placeholder: string
  icon?: React.ReactNode // instead of the +, e.g. a spinner while adding
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div className={cn('add-row flex shrink-0 items-center gap-3', className)}>
      {icon || <PlusIcon className="size-4 shrink-0 text-muted-foreground" />}
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => isEnter(e) && onAdd()}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
      />
      {children}
    </div>
  )
}
