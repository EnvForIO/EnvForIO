/**
 * One result: a name on one line, or a sentence on two with where it is from.
 */
import { Parts } from '@/components/Parts'
import { CommandItem, CommandShortcut } from '@/components/ui/command'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { cn } from '@/lib/utils'
import type { Row } from './rows'

/** What is chosen here also decides what the right side shows. */
const CHOSEN = 'data-[selected=true]:bg-selected'

export function PaletteRow({ row, onRun }: { row: Row; onRun: () => void }) {
  if (row.sentence) {
    return (
      <CommandItem
        value={row.id}
        onSelect={onRun}
        className={cn(CHOSEN, 'items-start gap-3 py-2')}
      >
        {row.icon && <row.icon className="mt-0.5" />}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-pretty">
            <Parts parts={row.sentence.sentence} hitClass="font-semibold" />
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {row.byline}
          </span>
        </span>
      </CommandItem>
    )
  }
  return (
    <CommandItem
      value={row.id}
      onSelect={onRun}
      className={cn(CHOSEN, 'gap-3 py-1.5')}
    >
      {row.icon && <row.icon />}
      {/* In a narrow window what does not fit beside the name goes below it. */}
      <span className="flex min-w-0 flex-1 items-baseline justify-between gap-x-4 max-[900px]:flex-wrap">
        <span className="min-w-0 truncate">{row.title}</span>
        {row.byline && (
          <span className="truncate text-xs text-muted-foreground min-[900px]:max-w-2/5 min-[900px]:shrink-0">
            {row.byline}
          </span>
        )}
      </span>
      {row.shortcut && (
        <CommandShortcut className="ms-0">
          {formatShortcutForDisplay(row.shortcut)}
        </CommandShortcut>
      )}
    </CommandItem>
  )
}
