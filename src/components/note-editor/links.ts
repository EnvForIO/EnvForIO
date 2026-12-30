/**
 * Opens links: a click on a rendered one; Ctrl+click, also on one being
 * edited, or Ctrl+Enter with the cursor in it, in place of the note. Web addresses go to the browser through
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
import { host, type LinkOpening } from './host'
import { isActive } from './preview/active'
import { linkTarget } from './preview/link-target'

export const isOutside = (target: string) => /^(?:https?|mailto):/i.test(target)

export function openLink(
  view: EditorView,
  target: string,
  how: LinkOpening
): void {
  if (!isOutside(target)) {
    host(view.state).openLink(target, how)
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

/** Where a link was clicked last. What it opens moves under the pointer that
 *  still rests there, and nobody points at that. */
let clickedAt: { x: number; y: number } | null = null
export const isWhereClicked = (e: { clientX: number; clientY: number }) =>
  clickedAt?.x === e.clientX && clickedAt.y === e.clientY

function clicked(view: EditorView, event: MouseEvent) {
  const element = (event.target as Element).closest<HTMLElement>('.note-link')
  if (!element || event.button !== 0) return null
  const link = linkOf(view, element)
  const inPlace = event.ctrlKey || event.metaKey
  if (!link || (link.isEdited && !inPlace)) return null
  return { target: link.target, how: { inPlace, element } }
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
      const link = clicked(view, event)
      if (link === null) return false
      clickedAt = { x: event.clientX, y: event.clientY }
      openLink(view, link.target, link.how)
      return true
    },
  }),
  keymap.of([
    {
      key: 'Mod-Enter',
      run: view => {
        const link = linkAt(view, view.state.selection.main.head)
        if (link) openLink(view, link.target, { inPlace: true })
        return link !== null
      },
    },
  ]),
]
