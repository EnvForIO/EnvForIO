/**
 * The right-click menu of a note. The app's own edit menu
 * (`ui/edit-menu.tsx`) works through the browser's undo and insert commands,
 * which change the page behind CodeMirror's back and damage the text; this one
 * looks the same and asks the editor instead.
 */
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { selectAll, undo } from '@codemirror/commands'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import {
  ArrowRightIcon,
  ClipboardPasteIcon,
  Columns2Icon,
  CopyIcon,
  ImageIcon,
  ScissorsIcon,
  TextSelectIcon,
  Undo2Icon,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { blockAt } from './code/coloured'
import { askPicture } from './code/open'
import { host } from './host'
import { isOutside, linkOf, openLink } from './links'
import { menuOpen } from './preview/active'
import { pasteCells } from './table/clipboard'
import { TableMenuItems } from './table/TableTools'

async function paste(view: EditorView): Promise<void> {
  const text = await readText().catch(() => '')
  if (text === '' || pasteCells(view, text)) return
  view.dispatch(view.state.replaceSelection(text), {
    userEvent: 'input.paste',
    scrollIntoView: true,
  })
}

export function NoteMenu({
  view,
  children,
}: {
  view: RefObject<EditorView | null>
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState(false)
  const [link, setLink] = useState<{
    target: string
    element: HTMLElement
  } | null>(null)

  // The code block under the pointer, in the note as it was then.
  const [code, setCode] = useState<{ state: EditorState; pos: number } | null>(
    null
  )

  const follows = useRef(false)
  const act = (action: (view: EditorView) => unknown) => () => {
    if (!view.current) return
    view.current.focus()
    action(view.current)
  }
  const onOpenChange = (open: boolean) => {
    const current = view.current
    if (!current) return
    if (open) setSelected(!current.state.selection.main.empty)
    current.dispatch({ effects: menuOpen.of(open) })
  }

  const codeAt = ({ target, clientX: x, clientY: y }: React.MouseEvent) => {
    const editor = view.current
    if (!editor || !(target as Element).closest('.note-code-line')) return null
    const pos = editor.posAtCoords({ x, y }, false)
    return blockAt(editor.state, pos) ? { state: editor.state, pos } : null
  }

  /** The link under the pointer, if the page can open it here. */
  const onContextMenu = (e: React.MouseEvent) => {
    setCode(codeAt(e))
    const at = e.target as Element
    const element = at.closest<HTMLElement>('.note-link')
    const found =
      element && view.current && host(view.current.state).opensBeside
        ? linkOf(view.current, element)
        : null
    setLink(
      element && found && !isOutside(found.target)
        ? { target: found.target, element }
        : null
    )
  }
  const follow = (inPlace: boolean) => () => {
    follows.current = true
    if (link && view.current)
      openLink(view.current, link.target, { inPlace, element: link.element })
  }

  return (
    <ContextMenu modal={false} onOpenChange={onOpenChange}>
      <ContextMenuTrigger asChild onContextMenu={onContextMenu}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={event => {
          event.preventDefault()
          // What a link opens gets the focus itself.
          if (!follows.current) view.current?.focus()
          follows.current = false
        }}
      >
        {link && (
          <>
            <ContextMenuItem onSelect={follow(false)}>
              <Columns2Icon />
              {t('noteEditor.openBeside')}
            </ContextMenuItem>
            <ContextMenuItem onSelect={follow(true)}>
              <ArrowRightIcon />
              {t('noteEditor.openInPlace')}
              <ContextMenuShortcut>
                {formatShortcutForDisplay('CmdOrCtrl+Enter')}
              </ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem onSelect={act(undo)}>
          <Undo2Icon />
          {t('editMenu.undo')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        {/* CodeMirror answers these two through the clipboard events. */}
        <ContextMenuItem
          disabled={!selected}
          onSelect={act(() => document.execCommand('cut'))}
        >
          <ScissorsIcon />
          {t('editMenu.cut')}
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!selected}
          onSelect={act(() => document.execCommand('copy'))}
        >
          <CopyIcon />
          {t('editMenu.copy')}
        </ContextMenuItem>
        <ContextMenuItem onSelect={act(paste)}>
          <ClipboardPasteIcon />
          {t('editMenu.paste')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={act(selectAll)}>
          <TextSelectIcon />
          {t('editMenu.selectAll')}
        </ContextMenuItem>
        {code && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onSelect={() => {
                if (view.current) askPicture(view.current, code.state, code.pos)
              }}
            >
              <ImageIcon />
              {t('code.picture.openThis')}
            </ContextMenuItem>
          </>
        )}
        <TableMenuItems view={view} />
      </ContextMenuContent>
    </ContextMenu>
  )
}
