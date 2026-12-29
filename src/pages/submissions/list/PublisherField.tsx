/** The publisher as text, with the known ones and those used before to choose
 *  from. */
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { Submission } from '@/lib/tauri-bindings'
import { PUBLISHERS } from './publishers'

export function PublisherField({
  id,
  value,
  onChange,
  onEnter,
  papers,
}: {
  id: string
  value: string
  onChange: (name: string) => void
  onEnter: (e: React.KeyboardEvent) => void
  papers: Submission[]
}) {
  const { t } = useTranslation()
  const used = papers.map(s => s.publisher).filter(name => name !== '')
  const publishers = [...new Set([...PUBLISHERS, ...used])]
  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onEnter}
        className="pe-9"
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('submissions.add.publishers')}
          className="absolute inset-y-0 end-0 grid w-9 place-items-center rounded-md text-muted-foreground hover:text-foreground"
        >
          <ChevronDownIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {publishers.map(name => (
            <DropdownMenuItem key={name} onSelect={() => onChange(name)}>
              <span className="truncate">{name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
