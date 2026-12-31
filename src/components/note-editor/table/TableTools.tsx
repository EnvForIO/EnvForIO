/**
 * The buttons at a table: a small bar while the cursor is in it, and the grips
 * and plus signs at the row and column pointed at. `tools.ts` says for which
 * cell they are and where they stand.
 */
import { Fragment, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import {
  ChevronDownIcon,
  EllipsisIcon,
  GripHorizontalIcon,
  GripVerticalIcon,
  PlusIcon,
  TableIcon,
  TextAlignCenterIcon,
  TextAlignEndIcon,
  TextAlignStartIcon,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ContextMenuItem,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { cn } from '@/lib/utils'
import { menuOpen } from '../preview/active'
import {
  type Action,
  addTable,
  columnActions,
  rowActions,
  tableActions,
} from './actions'
import { cursorPlace } from './cursor'
import { drag } from './drag'
import { addColumn, addRow, setAlign } from './edit'
import { change, closeSource } from './keys'
import type { PlaceInTable } from './kept'
import { rowsOf } from './tables'
import { type At, openSource, tableTools, type TableToolsHost } from './tools'

const button =
  'grid h-7 min-w-7.5 place-items-center rounded-md hover:bg-accent [&_svg]:size-4'

/**
 * A menu with what `make` gives when it opens. The actions stay the ones for
 * that moment; they find their cell again if the note changes meanwhile.
 */
function useActions(
  view: EditorView,
  host: TableToolsHost,
  make: () => Action[]
) {
  const [actions, setActions] = useState<Action[] | null>(null)
  const setOpen = (isOpen: boolean) => {
    // The editor stays in use, so that the cell keeps its frame.
    view.dispatch({ effects: menuOpen.of(isOpen) })
    host.hold(isOpen)
    setActions(isOpen ? make() : null)
  }
  return { actions, setOpen }
}

function Actions({
  view,
  actions,
  setOpen,
  children,
}: ReturnType<typeof useActions> & {
  view: EditorView
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu modal={false} open={actions !== null} onOpenChange={setOpen}>
      {children}
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={event => {
          event.preventDefault()
          view.focus()
        }}
      >
        {actions?.map(action => (
          <DropdownMenuItem
            key={action.label}
            variant={action.isDelete ? 'destructive' : 'default'}
            inset={!action.icon}
            onSelect={() => {
              view.focus()
              action.run()
            }}
          >
            {action.icon && <action.icon />}
            {t(action.label)}
            {action.keys && (
              <DropdownMenuShortcut>
                {formatShortcutForDisplay(action.keys)}
              </DropdownMenuShortcut>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** What `make` offers for a cell of the table, as the note is now. */
const actionsAt = (
  view: EditorView,
  at: PlaceInTable | null,
  make: (view: EditorView, at: PlaceInTable) => Action[]
) => (at ? make(view, at) : [])

// ---------------------------------------------------------------------------

const ALIGN = [
  ['start', 'noteTable.alignLeft', TextAlignStartIcon],
  ['center', 'noteTable.alignCenter', TextAlignCenterIcon],
  ['end', 'noteTable.alignRight', TextAlignEndIcon],
] as const

function BarMenu({
  view,
  host,
  label,
  isIcon = false,
  make,
  children,
}: {
  view: EditorView
  host: TableToolsHost
  label: string
  isIcon?: boolean
  make: (view: EditorView, at: PlaceInTable) => Action[]
  children: React.ReactNode
}) {
  const menu = useActions(view, host, () =>
    actionsAt(view, host.place('cursor'), make)
  )
  return (
    <Actions view={view} {...menu}>
      <DropdownMenuTrigger
        tabIndex={-1}
        aria-label={label}
        data-tip={isIcon ? label : undefined}
        className={cn(
          button,
          'aria-expanded:bg-accent',
          !isIcon && 'flex items-center gap-1 ps-2.5 pe-1.5'
        )}
      >
        {children}
      </DropdownMenuTrigger>
    </Actions>
  )
}

function Bar({
  view,
  host,
  at,
}: {
  view: EditorView
  host: TableToolsHost
  at: At
}) {
  const { t } = useTranslation()
  const now = at.align === 'none' ? 'start' : at.align
  const align = (to: 'start' | 'center' | 'end') => {
    const at = cursorPlace(view.state)
    if (!at) return
    const { table, column, cell } = at
    const offset = view.state.selection.main.head - (cell?.from ?? 0)
    const changes = setAlign(view.state, table, column, to)
    if (changes.length > 0) change(view, table, changes, at, offset)
  }
  const more = 'size-3.5! text-muted-foreground'
  return (
    <div role="toolbar" aria-label={t('noteTable.tools')} className="note-bar">
      {ALIGN.map(([to, label, Icon]) => (
        <button
          key={to}
          type="button"
          tabIndex={-1}
          aria-label={t(label)}
          aria-pressed={now === to}
          data-tip={t(label)}
          className={cn(
            button,
            now === to && 'bg-selected text-(--selected-text)'
          )}
          onClick={() => align(to)}
        >
          <Icon />
        </button>
      ))}
      <i className="mx-0.75 h-4.5 w-px bg-border" />
      <BarMenu {...{ view, host }} label={t('noteTable.row')} make={rowActions}>
        {t('noteTable.row')}
        <ChevronDownIcon className={more} />
      </BarMenu>
      <BarMenu
        {...{ view, host }}
        label={t('noteTable.column')}
        make={columnActions}
      >
        {t('noteTable.column')}
        <ChevronDownIcon className={more} />
      </BarMenu>
      <BarMenu
        {...{ view, host }}
        label={t('noteTable.more')}
        isIcon
        make={tableActions}
      >
        <EllipsisIcon />
      </BarMenu>
    </div>
  )
}

function Grip({
  view,
  host,
  isColumn,
}: {
  view: EditorView
  host: TableToolsHost
  isColumn: boolean
}) {
  const { t } = useTranslation()
  const menu = useActions(view, host, () =>
    actionsAt(view, host.place('grips'), isColumn ? columnActions : rowActions)
  )
  const label = isColumn ? 'noteTable.dragColumn' : 'noteTable.dragRow'
  return (
    <Actions view={view} {...menu}>
      <DropdownMenuTrigger
        tabIndex={-1}
        aria-label={t(isColumn ? 'noteTable.column' : 'noteTable.row')}
        data-tip={t(label)}
        className={isColumn ? 'note-grip note-grip-column' : 'note-grip'}
        onPointerDown={event => {
          event.preventDefault() // the menu opens when it is let go
          const at = event.button === 0 && host.place('grips')
          if (at)
            drag(view, event.nativeEvent, { ...at, isColumn }, () =>
              menu.setOpen(true)
            )
        }}
      >
        {isColumn ? <GripHorizontalIcon /> : <GripVerticalIcon />}
      </DropdownMenuTrigger>
    </Actions>
  )
}

function Plus({
  view,
  host,
  isColumn,
}: {
  view: EditorView
  host: TableToolsHost
  isColumn: boolean
}) {
  const { t } = useTranslation()
  const label = t(isColumn ? 'noteTable.addColumn' : 'noteTable.addRow')
  const add = () => {
    const table = host.place('grips')?.table
    if (!table) return
    const { state } = view
    view.focus()
    if (isColumn) {
      const column = table.align.length
      const changes = addColumn(state, table, column)
      change(view, table, changes, { row: 0, column })
    } else {
      const row = rowsOf(table)
      change(view, table, addRow(state, table, row), { row, column: 0 })
    }
  }
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      data-tip={label}
      className={
        isColumn ? 'note-grip note-plus-column' : 'note-grip note-plus-row'
      }
      onClick={add}
    >
      <PlusIcon />
    </button>
  )
}

/** Give it the editor once that is there. */
export function TableTools({ view }: { view: EditorView }) {
  const host = view.plugin(tableTools)
  return host && <Shown view={view} host={host} />
}

function Shown({ view, host }: { view: EditorView; host: TableToolsHost }) {
  const { t } = useTranslation()
  const tools = useSyncExternalStore(host.subscribe, host.snapshot)
  const { cursor, grips, source } = tools
  return createPortal(
    // A press here must not take the cursor out of the text.
    <div onMouseDown={event => event.preventDefault()}>
      {grips && (
        <>
          {grips.row > 0 && <Grip view={view} host={host} isColumn={false} />}
          <Grip view={view} host={host} isColumn />
          <Plus view={view} host={host} isColumn={false} />
          <Plus view={view} host={host} isColumn />
        </>
      )}
      {cursor && (
        <div className="note-bar-room">
          <Bar view={view} host={host} at={cursor} />
        </div>
      )}
      {source !== null && (
        <button
          type="button"
          tabIndex={-1}
          className="note-source-end"
          onClick={() => {
            const table = openSource(view.state)
            if (table) closeSource(view, table)
          }}
        >
          {t('noteTable.back')}
        </button>
      )}
    </div>,
    host.dom
  )
}

// ---------------------------------------------------------------------------

// This menu has more to show; moving has keys, the grips and the bar.
const isShort = (action: Action) => !action.keys

/** For the right-click menu of the note. */
export function TableMenuItems({
  view,
}: {
  view: React.RefObject<EditorView | null>
}) {
  const { t } = useTranslation()
  // Made once, when the menu opens.
  const [groups] = useState(() => (view.current ? menuOf(view.current) : []))
  const item = (action: Action) => (
    <ContextMenuItem
      key={action.label}
      variant={action.isDelete ? 'destructive' : 'default'}
      onSelect={() => {
        view.current?.focus()
        action.run()
      }}
    >
      {action.icon && <action.icon />}
      {t(action.label)}
    </ContextMenuItem>
  )
  return groups.map(actions => (
    <Fragment key={actions[0]?.label}>
      <ContextMenuSeparator />
      {actions.map(item)}
    </Fragment>
  ))
}

function menuOf(view: EditorView): Action[][] {
  const at = cursorPlace(view.state)
  if (!at)
    return [
      [{ label: 'noteTable.add', icon: TableIcon, run: () => addTable(view) }],
    ]
  return [
    rowActions(view, at).filter(isShort),
    columnActions(view, at).filter(isShort),
    tableActions(view, at),
  ]
}
