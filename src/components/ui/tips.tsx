/**
 * The one tooltip of a window, mounted once at its root. It shows two things:
 *
 * - the tip of a control (`lib/tip.ts`): after a short rest, at once when one
 *   was open just before, and at once when the keyboard moves to the control
 * - the whole text of anything our own classes cut off (`truncate`,
 *   `line-clamp-*`, a sidebar entry), after a longer rest. Only then is anything measured, so
 *   pointing and scrolling cost nothing.
 *
 * It listens on the document, so that lists of hundreds of rows carry no
 * tooltip of their own. In the opposite of the page's colours, as messages are.
 */
import { useEffect, useId, useState } from 'react'
import { isMovedByKey, watchKeys } from '@/lib/moved-by-key'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { Floating } from './floating'
import { Kbd } from './kbd'

const REST = 400 // ms on a control
const CUT_REST = 500 // ms on a text
const NEXT_AT_ONCE = 300 // ms after one closed
const LONGEST = 400 // characters

const TIP = '[data-tip]'
const CUT = '.truncate, [class*="line-clamp"], .nav-label'
/** Says something of its own, or wants no tip at all. */
const OWN = '[title], [data-tip], [data-no-tip]'

interface Shown {
  on: HTMLElement
  isCut: boolean // the text of `on`, not a tip of its own
}

/** Whether our CSS hides a part of its text. Asks for layout. */
function isCutOff(element: HTMLElement): boolean {
  if (element.scrollWidth > element.clientWidth) return true
  if (!element.matches('[class*="line-clamp"]')) return false
  // scrollHeight of a clamped box is not reliable; the text's own box is.
  const text = document.createRange()
  text.selectNodeContents(element)
  return text.getBoundingClientRect().height > element.clientHeight + 1
}

/** A menu is open, and `element` is not in it. */
const isUnderMenu = (element: HTMLElement) => {
  const menus = [...document.querySelectorAll('[role="menu"]')]
  return menus.length > 0 && !menus.some(menu => menu.contains(element))
}

export function Tips() {
  const id = useId()
  const [shown, setShown] = useState<Shown | null>(null)
  // The label can change while it shows ("Copy", then "Copied").
  const [, changed] = useState(0)

  useEffect(() => {
    let now: Shown | null = null
    let wanted: HTMLElement | null = null // resting on this one
    let quiet: HTMLElement | null = null // pressed: no tip until it is left
    let closedAt = -Infinity
    let timer: ReturnType<typeof setTimeout> | undefined

    const forget = () => {
      clearTimeout(timer)
      wanted = null
    }
    const hide = () => {
      forget()
      if (!now) return
      if (!now.isCut) closedAt = performance.now()
      if (now.on.getAttribute('aria-describedby') === id)
        now.on.removeAttribute('aria-describedby')
      now = null
      gone.disconnect()
      setShown(null)
    }
    // While one shows: its element can leave the page without a word.
    const gone = new MutationObserver(records => {
      if (!now?.on.isConnected || (!now.isCut && !now.on.dataset['tip'])) hide()
      else if (
        records.some(r => r.type === 'attributes' && r.target === now?.on)
      )
        changed(n => n + 1)
    })
    const show = (on: HTMLElement, isCut: boolean) => {
      forget()
      if (!on.isConnected || isUnderMenu(on)) return
      if (isCut && !isCutOff(on)) return
      if (now && now.on !== on) hide()
      now = { on, isCut }
      // Only what its name does not say already.
      const { tip, tipKeys } = on.dataset
      const name = on.getAttribute('aria-label') ?? on.textContent
      if (!isCut && (tipKeys || tip !== name))
        if (!on.hasAttribute('aria-describedby'))
          on.setAttribute('aria-describedby', id)
      gone.observe(document.body, {
        subtree: true,
        childList: true,
        attributeFilter: ['data-tip'],
      })
      setShown(now)
    }
    const showAfter = (on: HTMLElement, isCut: boolean, rest: number) => {
      if (wanted === on || now?.on === on) return
      forget()
      wanted = on
      timer = setTimeout(() => show(on, isCut), rest)
    }

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !(e.target instanceof Element)) return
      const control = e.target.closest<HTMLElement>(TIP)
      const text = control ? null : e.target.closest<HTMLElement>(CUT)
      const on = control ?? text
      if (quiet && quiet !== on) quiet = null
      if (now && now.on !== on) hide()
      if (!on || on === quiet || e.buttons !== 0) return forget()
      if (control) {
        const follows = performance.now() - closedAt < NEXT_AT_ONCE
        return showAfter(control, false, follows ? 0 : REST)
      }
      if (on.closest(OWN)) return forget()
      showAfter(on, true, CUT_REST)
    }
    const onOut = (e: PointerEvent) => {
      if (e.relatedTarget === null) hide() // out of the window
    }
    const onDown = (e: Event) => {
      quiet = (e.target as Element).closest?.<HTMLElement>(TIP) ?? null
      hide()
    }
    const onFocusIn = (e: FocusEvent) => {
      const on = e.target
      // Not a focus that a closing menu or dialog gives back.
      if (!(on instanceof HTMLElement) || !isMovedByKey()) return
      if (on.matches(TIP)) return show(on, false)
      const text = on.querySelector<HTMLElement>('[data-tip-on-focus]')
      if (text?.closest('[tabindex]') === on) showAfter(text, true, CUT_REST)
    }
    const onKey = (e: KeyboardEvent) => {
      if (!now) return forget()
      if (now.isCut) return hide()
      if (e.key !== 'Escape' || e.isComposing) return
      // Only the tip: a dialog under it stays for the next Escape.
      e.preventDefault()
      e.stopImmediatePropagation()
      hide()
    }

    const stop = new AbortController()
    const { signal } = stop
    const early = { signal, capture: true, passive: true }
    // The window's own listener runs before a dialog's on the document.
    window.addEventListener('keydown', onKey, { signal, capture: true })
    watchKeys(signal)
    document.addEventListener('pointerover', onOver, early)
    document.addEventListener('pointerout', onOut, early)
    document.addEventListener('pointerdown', onDown, early)
    document.addEventListener('focusin', onFocusIn, early)
    document.addEventListener('focusout', hide, early)
    document.addEventListener('scroll', hide, early)
    document.addEventListener('wheel', hide, early)
    document.addEventListener('dragstart', hide, early)
    window.addEventListener('blur', hide, { signal })
    return () => {
      stop.abort()
      hide()
    }
  }, [id])

  if (!shown) return null
  const { on, isCut } = shown
  const text = (isCut ? on.textContent : on.dataset['tip'])?.trim() ?? ''
  const keys = isCut ? undefined : on.dataset['tipKeys']
  return (
    <Floating
      anchor={on}
      align={isCut ? 'start' : 'center'}
      id={id}
      role="tooltip"
      data-slot="tooltip-content"
      // The whole text of a cut one is in the page already.
      aria-hidden={isCut || undefined}
      className="pointer-events-none flex max-w-[min(420px,calc(100vw-1rem))] items-center gap-2 rounded-md bg-inverted px-2 py-1 text-xs text-inverted-foreground"
    >
      <span className="min-w-0 break-words whitespace-pre-line">
        {text.length > LONGEST ? `${text.slice(0, LONGEST).trimEnd()}…` : text}
      </span>
      {keys && <Kbd>{formatShortcutForDisplay(keys)}</Kbd>}
    </Floating>
  )
}
