/**
 * The right-click menu of a note. The app's own edit menu
 * (`ui/edit-menu.tsx`) works through the browser's undo and insert commands,
 * which change the page behind CodeMirror's back and damage the text; this one
 * looks the same and asks the editor instead.
 */
import { useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { selectAll, undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import {
  ClipboardPasteIcon,
  CopyIcon,
  ScissorsIcon,
  TextSelectIcon,
  Undo2Icon,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { menuOpen } from './preview/active'

async function paste(view: EditorView): Promise<void> {
  const text = await readText().catch(() => '')
  if (text === '') return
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

  return (
    <ContextMenu modal={false} onOpenChange={onOpenChange}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={event => {
          event.preventDefault()
          view.current?.focus()
        }}
      >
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
      </ContextMenuContent>
    </ContextMenu>
  )
}
