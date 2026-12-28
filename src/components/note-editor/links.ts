/**
 * Opens links: a click on a rendered one, Ctrl+click on one being edited, or
 * Ctrl+Enter with the cursor in it. Web addresses go to the browser through
 * the system; everything else is for the app (`openLink`). What is behind one
 * shows in a card (`LinkPreview.tsx`).
 */
import { syntaxTree } from '@codemirror/language'
import type { Extension } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { openUrl } from '@tauri-apps/plugin-opener'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { host } from './host'
import { isActive } from './preview/active'
import { linkTarget } from './preview/link-target'

function open(view: EditorView, target: string): void {
  if (!/^(?:https?|mailto):/i.test(target)) {
    host(view.state).openLink(target)
    return
  }
  openUrl(target).catch(() => toast.error(i18n.t('noteEditor.openFailed')))
}

/** The link around `pos`, with its marks. */
export function linkAt(view: EditorView, pos: number) {
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, 1)
  for (; node; node = node.parent) {
    const link = linkTarget(node, (a, b) => view.state.sliceDoc(a, b))
    // The address inside [text](address) is a node too; take the outer one.
    if (link && node.parent?.name !== 'Link')
      return { ...link, from: node.from, to: node.to }
  }
  return null
}

/** The link that is drawn as `element`, and whether its source is open. */
export function linkOf(view: EditorView, element: HTMLElement) {
  // In a drawn table the text is not in the document.
  const { target } = element.dataset
  if (target) return { target, isEdited: false }
  const link = linkAt(view, view.posAtDOM(element))
  return (
    link && {
      target: link.target,
      isEdited: isActive(view.state, link.from, link.to),
    }
  )
}

function clicked(view: EditorView, event: MouseEvent): string | null {
  const element = (event.target as Element).closest<HTMLElement>('.note-link')
  if (!element || event.button !== 0) return null
  const link = linkOf(view, element)
  if (!link || (link.isEdited && !event.ctrlKey && !event.metaKey)) return null
  return link.target
}

export const links: Extension = [
  EditorView.domEventHandlers({
    // Stops the cursor from going there, which would show the source.
    mousedown: (event, view) => {
      if (clicked(view, event) === null) return false
      event.preventDefault()
      return true
    },
    click: (event, view) => {
      const target = clicked(view, event)
      if (target === null) return false
      open(view, target)
      return true
    },
  }),
  keymap.of([
    {
      key: 'Mod-Enter',
      run: view => {
        const link = linkAt(view, view.state.selection.main.head)
        if (link) open(view, link.target)
        return link !== null
      },
    },
  ]),
]
