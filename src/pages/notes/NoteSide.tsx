/**
 * What is at the side of a note: its outline above, who links to it below.
 * With room both stand beside the text; in a narrow note they are one panel
 * over it, behind the button in the bar (Ctrl+Shift+O). Each part is a
 * `note-side-part`, or nothing when it has nothing to show; then the text has
 * the room (pages.css).
 */
import { useEffect, useEffectEvent, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorHandle } from '@/components/note-editor'
import { Resizer } from '@/components/layout/Resizer'
import { LinkedFrom } from './LinkedFrom'
import { Outline } from './outline/Outline'
import { focusSide } from './outline/focus-side'
import './outline/side.css'

export function NoteSide({
  path,
  next,
  editor,
  isOver,
  onClose,
}: {
  path: string
  /** What is open from this note (`nameOfThing`). */
  next: string | undefined
  editor: EditorHandle | null
  /** Shown as a panel over the text. */
  isOver: boolean
  /** `toText`: the focus goes there. */
  onClose: (toText: boolean) => void
}) {
  const { t } = useTranslation()
  const side = useRef<HTMLElement>(null)
  const close = useEffectEvent(onClose)

  useEffect(() => {
    if (!isOver) return
    focusSide(side.current)
    const onPointerDown = (e: PointerEvent) => {
      const at = e.target as Element
      if (side.current?.contains(at)) return
      // Its button closes it itself; menus and messages lie over it.
      if (!at.closest('[data-side-button], [role="menu"], [data-sonner-toast]'))
        close(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [isOver])

  return (
    <>
      <Resizer column="linkedFrom" after className="note-side-edge" />
      <aside
        ref={side}
        tabIndex={-1}
        aria-label={t('outline.side')}
        className="note-side"
        onKeyDown={e => {
          if (e.key !== 'Escape' || e.defaultPrevented || !isOver) return
          e.preventDefault() // or the row would close a note
          onClose(true)
        }}
      >
        <Outline
          path={path}
          editor={editor}
          onGone={() => isOver && onClose(false)}
        />
        <LinkedFrom path={path} next={next} />
        <p className="note-side-none">{t('outline.none')}</p>
      </aside>
    </>
  )
}
