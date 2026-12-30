/**
 * One block of the row: what is in it, whole, and over that its title as a
 * strip while it stands at the edge. What is in it stays as it is under the
 * strip: its scroll place, its cursor and what can be undone.
 */
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorHandle } from '@/components/note-editor'
import { arrive } from '@/lib/motion'
import { tip } from '@/lib/tip'
import { clickedLink } from './open-in-row'
import { KIND_ICON } from './kind-icon'
import type { Panel } from './scene'

/** For a CSS string. */
const quoted = (text: string) =>
  `"${text.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\a ')}"`

export function RowPanel({
  box,
  panel,
  title,
  strip, // px
  via,
  isFound,
  isSettled,
  editor,
  onStrip,
  onUse,
  children,
}: {
  box: React.RefObject<HTMLElement | null>
  panel: Panel
  title: string
  strip: number
  /** The link in it that led to the next one. */
  via: string | undefined
  isFound: boolean
  isSettled: boolean
  editor: React.RefObject<EditorHandle | null>
  onStrip: () => void
  /** Clicked in, or the focus came into it. */
  onUse: () => void
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const { key, index, item, width, body, lines, look, more } = panel
  const isStrip = width === null
  const inner = useRef<HTMLDivElement>(null)

  // Set by hand: the place of the text is measured right before and after.
  const drawn = useRef<{ body: number; lines: number | null } | null>(null)
  useLayoutEffect(() => {
    const element = inner.current
    if (!element) return
    const last = drawn.current
    if (last?.body === body && last.lines === lines) return
    drawn.current = { body, lines }
    const change = () => {
      element.style.width = `${body}px`
      if (lines === null) element.style.removeProperty('--lines')
      else element.style.setProperty('--lines', `${lines}px`)
    }
    if (last && editor.current)
      editor.current.keepInSight(change, clickedLink())
    else change()
  }, [body, lines, editor])

  const { rises } = panel
  useLayoutEffect(() => {
    if (rises && inner.current) arrive([inner.current], 'below')
  }, [rises])

  const Icon = item.kind === 'note' ? null : KIND_ICON[item.kind]
  return (
    <section
      ref={box}
      data-key={key}
      aria-label={title}
      className="row-panel pane"
      data-look={look}
      data-move={panel.move}
      data-strip={isStrip || undefined}
      data-hidden={(panel.isHidden && isSettled) || undefined}
      data-found={isFound || undefined}
      // One that is coming may have the cursor already.
      inert={look === 'under' || look === 'going' || panel.isHidden}
      style={{
        zIndex:
          look === 'under' ? 0 : look === 'going' ? 200 : (index ?? 0) + 1,
        width: isStrip && isSettled ? strip : body,
        transform: `translateX(${panel.x}px)`,
      }}
    >
      {via !== undefined && (
        <style
          data-still
        >{`[data-key=${quoted(key)}] .note-link[data-to=${quoted(via)}] { background: var(--selected); box-shadow: 0 0 0 0.125rem var(--selected); border-radius: 0.125rem }`}</style>
      )}
      <div
        ref={inner}
        inert={isStrip}
        onFocus={onUse}
        onClick={onUse}
        className="row-body"
      >
        {children}
      </div>
      <button
        type="button"
        inert={!isStrip}
        data-still // when the page changes: see hooks/use-page-motion.ts
        aria-label={
          more > 0 ? t('notes.row.stripMore', { title, count: more }) : title
        }
        {...tip(title)}
        onClick={onStrip}
        className="row-strip"
        style={{ width: strip }}
      >
        {more > 0 && <b className="row-more">{`+${more}`}</b>}
        {Icon && <Icon className="size-4 shrink-0" />}
        <span className="truncate">{title}</span>
      </button>
    </section>
  )
}
