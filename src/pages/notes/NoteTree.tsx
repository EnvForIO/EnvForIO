/**
 * The folder tree: click or Enter opens a note, arrows walk and fold, F2
 * renames, Delete moves to the recycle bin, dragging moves, and the
 * right-click menu has all of it.
 *
 * Only the rows in view are drawn, so a folder of thousands opens at once.
 * That is why the tree keeps the keyboard focus and points at the current
 * row, instead of moving the focus from row to row.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNoteTree } from '@/api/notes'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { cn } from '@/lib/utils'
import { useScaled } from '@/hooks/use-scaled'
import { useNotesStore } from '@/store/notes-store'
import { notesIn } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { DeleteFolderDialog } from './DeleteFolderDialog'
import { NoteTreeRow } from './NoteTreeRow'
import { TreeMenu } from './TreeMenu'
import {
  childrenByFolder,
  foldersAbove,
  visibleRows,
  type TreeRow,
} from './tree'
import { useTreeDrag } from './useTreeDrag'
import { useTreeKeys } from './useTreeKeys'
import type { TreeActions } from './useTreeActions'

const SPARE_ROWS = 10 // drawn above and below, so fast scrolling shows no gap

const rowId = (path: string) => `note-row-${path}`

export function NoteTree({ actions }: { actions: TreeActions }) {
  const { t } = useTranslation()
  const ROW_HEIGHT = useScaled(34)
  const { data: tree } = useNoteTree()
  const openFolders = useNotesStore(state => state.openFolders)
  const cursor = useNotesStore(state => state.cursor)
  const renaming = useNotesStore(state => state.renaming)
  const notePath = useUIStore(state => state.notePath)
  const noteRow = useUIStore(state => state.noteRow)
  const open = new Set(notesIn(noteRow))
  const list = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 1200 })
  const [menuRow, setMenuRow] = useState<TreeRow | null>(null)

  const rows = tree ? visibleRows(childrenByFolder(tree), openFolders) : []
  const at = rows.findIndex(row => row.path === cursor)

  // The open note shows in the tree, wherever it was opened from.
  useEffect(() => {
    if (notePath === null) return
    const { openFoldersOf, setCursor } = useNotesStore.getState()
    openFoldersOf(foldersAbove(notePath))
    setCursor(notePath)
  }, [notePath])

  // The current row stays in view. Also once the row is there: a new note
  // is opened before the tree has it.
  useEffect(() => {
    const element = list.current
    if (!element || at < 0) return
    const top = at * ROW_HEIGHT
    const bottom = top + ROW_HEIGHT
    if (top < element.scrollTop) element.scrollTop = top
    else if (bottom > element.scrollTop + element.clientHeight)
      element.scrollTop = bottom - element.clientHeight
  }, [at, ROW_HEIGHT])

  const measure = () => {
    const element = list.current
    if (element)
      setView({ top: element.scrollTop, height: element.clientHeight })
  }
  useEffect(() => {
    if (!list.current) return
    const observer = new ResizeObserver(() => {
      const element = list.current
      if (element)
        setView({ top: element.scrollTop, height: element.clientHeight })
    })
    observer.observe(list.current)
    return () => observer.disconnect()
  }, [])

  const activate = (row: TreeRow) => {
    const { setCursor, setFolderOpen } = useNotesStore.getState()
    setCursor(row.path)
    if (row.isFolder) setFolderOpen(row.path, !openFolders.has(row.path))
    else useUIStore.getState().openNote(row.path)
  }

  /** The row under the pointer; null below the last one. */
  const rowUnder = (e: React.MouseEvent): TreeRow | null => {
    const element = (e.target as Element).closest('[data-path]')
    const path = element?.getAttribute('data-path')
    return rows.find(row => row.path === path) ?? null
  }
  const { dropFolder, handlers: drag } = useTreeDrag(rowUnder, actions)
  const rowsInView = Math.floor(view.height / ROW_HEIGHT)
  const onKeyDown = useTreeKeys({ rows, at, rowsInView, activate, actions })

  const first = Math.max(0, Math.floor(view.top / ROW_HEIGHT) - SPARE_ROWS)
  const drawn = rows.slice(first, first + rowsInView + 2 * SPARE_ROWS)

  return (
    <>
      <ContextMenu modal={false}>
        <ContextMenuTrigger asChild>
          <div
            ref={list}
            role="tree"
            aria-label={t('notes.tree')}
            aria-activedescendant={
              cursor !== null && at >= 0 ? rowId(cursor) : undefined
            }
            tabIndex={0}
            onKeyDown={onKeyDown}
            onContextMenu={e => {
              const row = rowUnder(e)
              setMenuRow(row)
              if (row) useNotesStore.getState().setCursor(row.path)
            }}
            onScroll={measure}
            {...drag}
            className={cn(
              'group/tree min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin] list-pad pb-6 focus-visible:-outline-offset-2!',
              dropFolder === '' && 'bg-primary/[0.06]'
            )}
          >
            <div
              role="presentation"
              className="relative"
              style={{ height: rows.length * ROW_HEIGHT }}
            >
              {drawn.map((row, i) => (
                <NoteTreeRow
                  key={row.path}
                  id={rowId(row.path)}
                  row={row}
                  top={(first + i) * ROW_HEIGHT}
                  height={ROW_HEIGHT}
                  isOpen={openFolders.has(row.path)}
                  isShown={row.path === notePath}
                  isBeside={row.path !== notePath && open.has(row.path)}
                  isCurrent={row.path === cursor}
                  isDropTarget={row.path === dropFolder}
                  isRenaming={row.path === renaming}
                  onActivate={() => activate(row)}
                  onRename={name => {
                    void actions.rename(row.path, name)
                    list.current?.focus()
                  }}
                />
              ))}
            </div>
            {tree && rows.length === 0 && (
              <p className="px-2 text-ui text-muted-foreground">
                {t('notes.emptyTree')}
              </p>
            )}
          </div>
        </ContextMenuTrigger>
        <TreeMenu row={menuRow} actions={actions} />
      </ContextMenu>
      <DeleteFolderDialog actions={actions} />
    </>
  )
}
