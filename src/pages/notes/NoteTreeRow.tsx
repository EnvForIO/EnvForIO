/** One folder or note in the tree, or the field its new name is typed in. */
import { ChevronRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'
import type { TreeRow } from './tree'

const INDENT = 14 // px a level

export function NoteTreeRow({
  id,
  row,
  top,
  height,
  isOpen,
  isShown,
  isBeside,
  isCurrent,
  isDropTarget,
  isRenaming,
  onActivate,
  onRename,
}: {
  id: string
  row: TreeRow
  top: number // px
  height: number // px
  isOpen: boolean // a folder that is
  isShown: boolean // the note in use
  isBeside: boolean // open beside it
  isCurrent: boolean // where the keyboard is
  isDropTarget: boolean
  isRenaming: boolean
  onActivate: () => void
  onRename: (name: string) => void
}) {
  return (
    <div
      id={id}
      data-path={row.path}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={row.isFolder ? isOpen : undefined}
      aria-selected={isShown}
      draggable={!isRenaming}
      onClick={isRenaming ? undefined : onActivate}
      style={{
        top,
        height: height - 2,
        paddingInlineStart: 6 + row.depth * INDENT,
      }}
      className={cn(
        'absolute inset-x-0 flex items-center gap-1 rounded-md pe-2 text-ui select-none hover:bg-accent',
        isBeside && 'text-primary',
        isShown &&
          'bg-selected font-medium text-selected-text hover:bg-selected',
        isCurrent &&
          'outline-ring group-focus-visible/tree:outline-2 group-focus-visible/tree:-outline-offset-2',
        isDropTarget && 'bg-primary/10'
      )}
    >
      {row.isFolder ? (
        <ChevronRightIcon
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground transition-transform duration-100',
            isOpen && 'rotate-90'
          )}
        />
      ) : (
        <span className="w-3.5 shrink-0" />
      )}
      {isRenaming ? (
        <NameField name={row.name} onDone={onRename} />
      ) : (
        <span className="truncate">{row.name}</span>
      )}
    </div>
  )
}

function NameField({
  name,
  onDone,
}: {
  name: string
  onDone: (name: string) => void
}) {
  const { t } = useTranslation()
  return (
    <input
      autoFocus
      defaultValue={name}
      aria-label={t('notes.name')}
      onFocus={e => e.currentTarget.select()}
      onBlur={e => onDone(e.currentTarget.value)}
      onKeyDown={e => {
        if (isEnter(e)) e.currentTarget.blur()
        if (e.key === 'Escape') {
          e.currentTarget.value = name
          e.currentTarget.blur()
        }
      }}
      className="h-6 min-w-0 flex-1 rounded-sm bg-background px-1 font-normal ring-1 ring-ring outline-none"
    />
  )
}
