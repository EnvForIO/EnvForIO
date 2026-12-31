/**
 * A few tools at text selected with the mouse, a moment after the button is
 * let go. They never come by the keyboard, go with the first key, and can be
 * turned off in Settings, Appearance.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import {
  BoldIcon,
  FileTextIcon,
  HighlighterIcon,
  ItalicIcon,
  LinkIcon,
  QuoteIcon,
  UnlinkIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { place } from '@/components/ui/floating'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { usePreferences } from '@/services/preferences'
import i18n from '@/i18n/config'
import { keep } from '../table/kept'
import { host, type LinkSuggestion } from '../host'
import { menuOpen } from '../preview/active'
import {
  isPieceOn,
  nameOf,
  pieceOf,
  toggleFormula,
  toggleKind,
  toggleLink,
  wholeAround,
} from './change'
import { citeAfter } from './cite'

const REST = 280 // ms after the button is let go
const MOST = 7 // links to choose from

const KINDS = [
  ['bold', 'selectTools.bold', BoldIcon, 'CmdOrCtrl+B'],
  ['italic', 'selectTools.italic', ItalicIcon, 'CmdOrCtrl+I'],
  ['mark', 'selectTools.mark', HighlighterIcon, undefined],
] as const

export function SelectTools({ view }: { view: EditorView }) {
  const { data: preferences } = usePreferences()
  const isWanted = preferences?.select_tools ?? true
  return isWanted ? <AtSelection view={view} /> : null
}

function AtSelection({ view }: { view: EditorView }) {
  // What was selected. A new one draws them anew, as after a change.
  const [shown, setShown] = useState<Selected | null>(null)

  useEffect(() => {
    let timer = 0
    let isShown = false
    const hide = () => {
      window.clearTimeout(timer)
      if (!isShown) return
      isShown = false
      setShown(null)
    }
    const down = (event: MouseEvent) => {
      if (isTool(event.target)) return
      hide()
      if (event.button !== 0 || !view.contentDOM.contains(event.target as Node))
        return
      // Wherever the button is let go.
      window.addEventListener('mouseup', up, { once: true, signal })
    }
    const up = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const { state } = view
        const { from, to } = state.selection.main
        if (!view.dom.isConnected || !view.hasFocus) return
        if (state.sliceDoc(from, to).trim() === '' || !pieceOf(state)) return
        isShown = true
        setShown(selected(view))
      }, REST)
    }
    const key = (event: KeyboardEvent) => {
      if (!isTool(event.target)) hide()
    }
    const stop = new AbortController()
    const { signal } = stop
    window.addEventListener('mousedown', down, { signal, capture: true })
    window.addEventListener('keydown', key, { signal, capture: true })
    window.addEventListener('blur', hide, { signal })
    window.addEventListener('resize', hide, { signal })
    document.addEventListener(
      'scroll',
      event => {
        if (!isTool(event.target)) hide()
      },
      { signal, capture: true, passive: true }
    )
    return () => {
      stop.abort()
      window.clearTimeout(timer)
    }
  }, [view])

  const again = (stays: boolean) => setShown(stays ? selected(view) : null)
  return shown && <Tools view={view} selected={shown} onDone={again} />
}

interface Selected {
  /** Runs `act` if the same text is still selected, and says so if not. */
  run(act: () => void): boolean
}

function selected(view: EditorView): Selected {
  const { from, to } = view.state.selection.main
  const kept = keep(view, from, to)
  const run = (act: () => void) => {
    const now = kept()
    const { main } = view.state.selection
    const isSame = now?.from === main.from && now.to === main.to
    if (isSame) act()
    else toast(i18n.t('selectTools.changedMeanwhile'))
    return isSame
  }
  return { run }
}

const isTool = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('.note-select-tools, .note-select-links') !== null

function Tools({
  view,
  selected,
  onDone,
}: {
  view: EditorView
  selected: Selected
  onDone(stays: boolean): void
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const { state } = view
  const piece = pieceOf(state)
  const act = (change: () => void, stays = false) =>
    onDone(selected.run(change) && stays)

  useLayoutEffect(() => {
    const { from, to } = view.state.selection.main
    const start = view.coordsAtPos(from, 1)
    const end = view.coordsAtPos(to, -1)
    if (!box.current || !start || !end) return
    const isOneLine = Math.abs(start.top - end.top) < 4
    const right = isOneLine ? end.right : view.dom.getBoundingClientRect().right
    const left = start.left
    const size = {
      width: box.current.offsetWidth,
      height: box.current.offsetHeight,
    }
    // Above the text, so that it does not cover what is read next.
    const above = start.top - size.height - 6
    const spot = place(
      {
        left,
        width: Math.min(right - left, 480),
        top: start.top,
        bottom: end.bottom,
      },
      size,
      { width: window.innerWidth, height: window.innerHeight },
      6,
      'center'
    )
    box.current.style.left = `${spot.left}px`
    box.current.style.top = `${above >= 8 ? above : spot.top}px`
  }, [view, selected])

  if (!piece) return null
  const whole = wholeAround(piece)
  const button =
    'grid h-7 w-7.5 place-items-center rounded-md hover:bg-accent [&_svg]:size-4'
  const on = 'bg-selected text-(--selected-text)'
  return createPortal(
    <div
      ref={box}
      role="toolbar"
      aria-label={t('selectTools.label')}
      className="note-select-tools"
      // A press here must not take the selection away.
      onMouseDown={event => event.preventDefault()}
    >
      {KINDS.map(([kind, label, Icon, keys]) => {
        const isKind = isPieceOn(piece, kind)
        return (
          <button
            key={kind}
            type="button"
            tabIndex={-1}
            aria-label={t(label)}
            aria-pressed={isKind}
            {...tip(t(label), keys)}
            className={cn(button, isKind && on)}
            onClick={() => act(() => toggleKind(view, kind), true)}
          >
            <Icon />
          </button>
        )
      })}
      <i className="mx-0.75 h-4.5 w-px bg-border" />
      {whole === 'link' ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t('selectTools.unlink')}
          aria-pressed
          {...tip(t('selectTools.unlink'))}
          className={cn(button, on)}
          onClick={() => act(() => toggleLink(view, null))}
        >
          <UnlinkIcon />
        </button>
      ) : (
        <Links
          view={view}
          name={nameOf(piece)}
          className={button}
          onLink={target => act(() => toggleLink(view, target))}
        />
      )}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('selectTools.cite')}
        {...tip(t('selectTools.cite'))}
        className={button}
        onClick={() => act(() => citeAfter(view))}
      >
        <QuoteIcon />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('selectTools.formula')}
        aria-pressed={whole === 'formula'}
        {...tip(t('selectTools.formula'), '$')}
        className={cn(button, whole === 'formula' && on)}
        onClick={() => act(() => toggleFormula(view))}
      >
        <span className="font-serif text-base/5 font-semibold italic">x</span>
      </button>
    </div>,
    document.body
  )
}

/** What the text can lead to: notes that go by such a name, and a new one. */
function Links({
  view,
  name,
  className,
  onLink,
}: {
  view: EditorView
  name: string
  className: string
  onLink(target: string): void
}) {
  const { t } = useTranslation()
  const [found, setFound] = useState<LinkSuggestion[] | null>(null)
  const open = async () => {
    const { suggestLinks } = host(view.state)
    const ask = (query: string) => suggestLinks(query).catch(() => [])
    const fitting = await ask(name)
    // Few by this name: also those used last.
    const others = fitting.length < MOST ? await ask('') : []
    const all = [
      ...fitting,
      ...others.filter(o => !fitting.some(f => f.insert === o.insert)),
    ]
    if (!view.dom.isConnected) return // closed while it asked
    view.dispatch({ effects: menuOpen.of(true) })
    setFound(all.slice(0, MOST))
  }
  const target = name.replace(/[[\]|#^\\/:*?"<>]/g, ' ').trim()
  const isThere = found?.some(({ insert }) => insert === target)
  return (
    <DropdownMenu
      modal={false}
      open={found !== null}
      onOpenChange={isOpen => {
        if (isOpen) return void open()
        view.dispatch({ effects: menuOpen.of(false) })
        setFound(null)
      }}
    >
      <DropdownMenuTrigger
        tabIndex={-1}
        aria-label={t('selectTools.link')}
        {...tip(t('selectTools.link'))}
        className={cn(className, 'aria-expanded:bg-accent')}
      >
        <LinkIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="note-select-links"
        onCloseAutoFocus={event => {
          event.preventDefault()
          view.focus()
        }}
      >
        {found?.map(({ label, about, insert, kind }) => (
          <DropdownMenuItem key={insert} onSelect={() => onLink(insert)}>
            {kind === 'note' ? <FileTextIcon /> : <LinkIcon />}
            <span className="min-w-0 truncate">{label}</span>
            {about && (
              <span className="ms-auto min-w-0 truncate text-xs text-muted-foreground">
                {about}
              </span>
            )}
          </DropdownMenuItem>
        ))}
        {!isThere && target !== '' && (
          <DropdownMenuItem onSelect={() => onLink(target)}>
            <LinkIcon />
            <span className="min-w-0 truncate">
              {t('selectTools.newNote', { name: target })}
            </span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
