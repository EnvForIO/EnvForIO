/** Text with the words that were looked for marked. */
import type { TextPart } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'

export function Parts({
  parts,
  hitClass,
}: {
  parts: TextPart[]
  hitClass: string
}) {
  return parts.map((part, i) =>
    part.hit ? (
      <mark key={i} className={cn('bg-transparent text-inherit', hitClass)}>
        {part.text}
      </mark>
    ) : (
      part.text
    )
  )
}
