/**
 * What stands in place of a note that cannot be drawn: a plain message and its
 * text. Only the editor is gone then, not the page around it.
 */
import { Component, type ReactNode, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { logger } from '@/lib/logger'
import type { EditorHandle } from './host'

function PlainText({
  text,
  onReady,
}: {
  text: string
  onReady?: ((handle: EditorHandle) => void) | undefined
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLTextAreaElement>(null)
  // The page waits for it before it shows the note.
  useEffect(() => {
    onReady?.({
      keepInSight: change => change(),
      focus: () => box.current?.focus({ preventScroll: true }),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="note-column flex h-full flex-col gap-3 py-2">
      <p role="alert" className="text-ui text-soon">
        {t('noteEditor.notDrawn')}
      </p>
      <textarea
        ref={box}
        readOnly
        value={text}
        aria-label={t('noteEditor.label')}
        className="min-h-40 w-full flex-1 resize-none bg-transparent font-mono text-sm outline-none"
      />
    </div>
  )
}

interface Props {
  /** Its latest text, also of what was typed last. */
  text: () => string
  onReady?: ((handle: EditorHandle) => void) | undefined
  children: ReactNode
}

export class PlainNote extends Component<Props, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch(error: Error) {
    logger.error('A note cannot be drawn', {
      error: error.message,
      stack: error.stack,
    })
  }

  override render() {
    const { text, onReady, children } = this.props
    return this.state.failed ? (
      <PlainText text={text()} onReady={onReady} />
    ) : (
      children
    )
  }
}
