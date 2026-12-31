/**
 * The card on a citation: the paper, where in it, and a way to open it beside
 * the note; the formula of an equation; or what is wrong with a key, with
 * "Choose the paper". When it opens is as for links (`LinkPreview.tsx`).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import { Button } from '@/components/ui/button'
import { HoverCard, useHoverCard } from '@/components/ui/hover-card'
import { host } from '../host'
import { openLink } from '../links'
import { renderMath } from '../math/render'
import { ChoosePaper } from './ChoosePaper'
import { equationAt } from './draw'
import { setApart } from './change'
import { CHOOSE, type Choosing } from './references'
import { citeAround, citesOf } from './state'
import { isEquation, runsOn } from './syntax'
import { gap } from '@/i18n/words'

const OPEN_AFTER = 350 // ms

function EquationCard({ view, label }: { view: EditorView; label: string }) {
  const { t } = useTranslation()
  const found = equationAt(view.state, label)
  if (!found)
    return (
      <>
        <p className="text-ui font-medium">{t('cite.noEquation')}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {isEquation(label)
            ? t('cite.nameEquation', { label: `{#${label}}` })
            : t('math.nameEquation', { label: `\\label{${label}}` })}
        </p>
      </>
    )
  const { html, error } = renderMath(found.tex, true, found.macros)
  return (
    <>
      {error === null ? (
        <div
          className="overflow-hidden"
          dangerouslySetInnerHTML={{ __html: html }} // KaTeX's own output
        />
      ) : (
        <p className="font-mono text-xs break-words">{found.tex}</p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        {t('math.equation', { number: found.sign, label })}
      </p>
    </>
  )
}

function PaperCard({
  view,
  of,
  place,
  onChoose,
  onOpen,
}: {
  view: EditorView
  of: string // the key
  place: string | undefined
  onChoose: () => void
  onOpen: (reference: string) => void
}) {
  const { t } = useTranslation()
  const citation = citesOf(view.state).library.get(of)
  if (!citation) return null
  const { paper, isUnsure } = citation
  const { previewLink, opensBeside } = host(view.state)
  if (!paper)
    return (
      <>
        <p className="text-ui font-medium">{t('cite.notFound')}</p>
        <p className="mt-1 text-xs break-words text-muted-foreground">
          {t('cite.aboutLost', { key: of })}
        </p>
        <Button size="sm" className="mt-3" onClick={onChoose}>
          {t('cite.choose')}
        </Button>
      </>
    )
  return (
    <>
      <div className="max-h-52 overflow-hidden">
        {previewLink?.(paper.reference)}
      </div>
      {place && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t('cite.citedAt', { place })}
        </p>
      )}
      {isUnsure && (
        <p className="mt-2 text-xs text-soon">
          {t('cite.unsure', { key: of })}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onOpen(paper.reference)}
        >
          {opensBeside ? t('noteEditor.openBeside') : t('cite.open')}
        </Button>
        {isUnsure && (
          <Button size="sm" variant="secondary" onClick={onChoose}>
            {t('cite.choose')}
          </Button>
        )}
      </div>
    </>
  )
}

/** Where the citation drawn as `element` is, if only EnvForIO reads it as one. */
function runningOn(view: EditorView, element: Element, key: string) {
  const box = element.closest<HTMLElement>('.note-cite')
  // In a drawn table the text is not in the document.
  if (!box || box.dataset['cite'] !== undefined) return null
  const pos = view.posAtDOM(box)
  const cite = citeAround(view.state, pos)
  const part = cite?.parts.find(p => p.key === key)
  if (!cite || !part) return null
  return runsOn(view.state.doc.toString(), cite, part) ? pos : null
}

/** Below what the card says: a way to make it right for others, never by
 *  itself. */
function Apart({
  view,
  element,
  of,
  onDone,
}: {
  view: EditorView
  element: Element
  of: string // the key
  onDone: () => void
}) {
  const { t } = useTranslation()
  const at = runningOn(view, element, of)
  if (at === null) return null
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {t('cite.runsOn')}
      {gap()}
      <button
        type="button"
        className="note-choose"
        onClick={() => {
          onDone()
          setApart(view, at, of)
        }}
      >
        {t('cite.setApart')}
      </button>
    </p>
  )
}

/** The citation at the cursor, its source open. */
function citedAtCursor(view: EditorView) {
  const { head } = view.state.selection.main
  const parts = citeAround(view.state, head)?.parts ?? []
  const part = parts.find(p => head <= p.to) ?? parts.at(-1)
  if (!part) return null
  const { node } = view.domAtPos(part.from + 1)
  const element = node instanceof Element ? node : node.parentElement
  return element && { key: part.key, element }
}

export function CitePreview({
  view: editor,
  children,
}: {
  view: React.RefObject<EditorView | null>
  children: React.ReactNode
}) {
  const card = useHoverCard(OPEN_AFTER)
  const [choosing, setChoosing] = useState<Choosing | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // A click goes into the source. Once that closes, the citation is back under
  // the pointer that still rests there, and nobody points at it.
  const pressed = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const around = box.current
    const onChoose = (e: Event) =>
      setChoosing((e as CustomEvent<Choosing>).detail)
    around?.addEventListener(CHOOSE, onChoose)
    return () => around?.removeEventListener(CHOOSE, onChoose)
  }, [])

  const onPointerOver = (e: React.PointerEvent) => {
    const element = (e.target as Element).closest<HTMLElement>('.note-cited')
    const key = element?.dataset['key']
    if (!element || key === undefined) return card.leave()
    if (card.open?.anchor === element) return card.stay()
    const last = pressed.current
    if (last?.x === e.clientX && last.y === e.clientY) return
    if (!choosing && !document.querySelector('[role="menu"]'))
      card.enter(e, key, element)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const isAsked = e.code === 'Space' && e.shiftKey && (e.ctrlKey || e.metaKey)
    const cited = isAsked && editor.current && citedAtCursor(editor.current)
    if (cited) {
      e.preventDefault()
      e.stopPropagation()
      card.show(cited.key, cited.element)
    } else if (card.open && !['Control', 'Shift', 'Meta'].includes(e.key)) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
      }
      card.close()
    }
  }

  const view = editor.current
  const { open } = card
  // The cards are not in the box: a press on one would close it.
  return (
    <>
      <div
        ref={box}
        className="contents"
        onPointerOver={onPointerOver}
        onPointerLeave={card.leave}
        onPointerDownCapture={e => {
          pressed.current = { x: e.clientX, y: e.clientY }
          card.close()
        }}
        onKeyDownCapture={onKeyDown}
      >
        {children}
      </div>
      {open?.anchor.isConnected && view && (
        <HoverCard
          anchor={open.anchor}
          {...card.onCard}
          className="w-90 empty:hidden"
        >
          {isEquation(open.id) ||
          (open.anchor as HTMLElement).dataset['equation'] !== undefined ? (
            <EquationCard view={view} label={open.id} />
          ) : (
            <PaperCard
              view={view}
              of={open.id}
              place={(open.anchor as HTMLElement).dataset['place']}
              onChoose={() => {
                setChoosing({ of: open.id, anchor: open.anchor })
                card.close()
              }}
              onOpen={reference => {
                card.close()
                const element = open.anchor as HTMLElement
                openLink(view, reference, { inPlace: false, element })
              }}
            />
          )}
          <Apart
            view={view}
            element={open.anchor}
            of={open.id}
            onDone={card.close}
          />
        </HoverCard>
      )}
      {choosing && view && (
        <ChoosePaper
          key={choosing.of}
          view={view}
          {...choosing}
          onDone={() => {
            setChoosing(null)
            view.focus()
          }}
        />
      )}
    </>
  )
}
