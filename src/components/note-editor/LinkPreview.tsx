/**
 * The card with what is behind a link in the text: when the pointer rests on
 * one, or on Ctrl+Shift+Space with the cursor in it. What it shows comes from
 * the page around the editor (`previewLink`); here is only when it opens. Not
 * while its source is being edited, text is being selected or a menu is open.
 */
import type { EditorView } from '@codemirror/view'
import { HoverCard, useHoverCard } from '@/components/ui/hover-card'
import type { NoteEditorProps } from './host'
import { isWhereClicked, linkAt, linkOf } from './links'

const OPEN_AFTER = 350 // ms

/** The drawn link at the cursor. */
function linkAtCursor(view: EditorView) {
  const link = linkAt(view, view.state.selection.main.head)
  if (!link) return null
  const drawn = [
    ...view.contentDOM.querySelectorAll<HTMLElement>('.note-link'),
  ].find(element => {
    const at = view.posAtDOM(element)
    return at >= link.from && at <= link.to
  })
  return drawn ? { target: link.target, element: drawn } : null
}

export function LinkPreview({
  view,
  preview,
  children,
}: {
  view: React.RefObject<EditorView | null>
  preview: NoteEditorProps['previewLink']
  children: React.ReactNode
}) {
  const card = useHoverCard(OPEN_AFTER)
  if (!preview) return children

  const onPointerOver = (e: React.PointerEvent) => {
    const element = (e.target as Element).closest<HTMLElement>('.note-link')
    if (!element) return card.leave()
    if (isWhereClicked(e)) return
    if (card.open?.anchor === element) return card.stay()
    if (!view.current || document.querySelector('[role="menu"]')) return
    const link = linkOf(view.current, element)
    if (link && !link.isEdited) card.enter(e, link.target, element)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.code === 'Space' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
      const link = view.current && linkAtCursor(view.current)
      if (!link) return
      e.preventDefault()
      e.stopPropagation()
      card.show(link.target, link.element)
    } else if (card.open && !['Control', 'Shift', 'Meta'].includes(e.key)) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
      }
      card.close() // typing goes on under it
    }
  }

  return (
    <div
      className="contents"
      onPointerOver={onPointerOver}
      onPointerLeave={card.leave}
      onPointerDownCapture={card.close}
      onKeyDownCapture={onKeyDown}
    >
      {children}
      {card.open?.anchor.isConnected && (
        <HoverCard
          anchor={card.open.anchor}
          {...card.onCard}
          // Nothing is drawn until there is something to say.
          className="max-h-70 w-90 overflow-hidden empty:hidden"
        >
          {preview(card.open.id)}
        </HoverCard>
      )}
    </div>
  )
}
