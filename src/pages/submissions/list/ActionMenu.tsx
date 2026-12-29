/** What can be done with a paper, under the dots of its line or its page. */
import { Fragment } from 'react'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import type { Action } from './use-actions'

export function ActionMenu({ menu }: { menu: Action[][] }) {
  return (
    <DropdownMenuContent
      align="end"
      onClick={e => e.stopPropagation()}
      // Else its keys would be the row's.
      onKeyDown={e => e.stopPropagation()}
    >
      {menu.map((part, i) => (
        <Fragment key={part[0]?.id}>
          {i > 0 && <DropdownMenuSeparator />}
          {part.map(({ id, icon: Icon, label, run, isDelete }) => (
            <DropdownMenuItem
              key={id}
              variant={isDelete ? 'destructive' : 'default'}
              onSelect={run}
            >
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
        </Fragment>
      ))}
    </DropdownMenuContent>
  )
}
