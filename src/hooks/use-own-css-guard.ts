/**
 * The user's own CSS must leave the main window usable: this looks whenever
 * another sheet or another page is shown, and every few seconds, as an
 * animation or a dialog can hide the page later; and tells Rust, which turns the
 * sheet off (`lib/own-css/check.ts`, `service/style`). Also says why it was
 * turned off, for whom is not in Settings just now.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { saidText } from '@/api/error-text'
import { useOwnCss } from '@/api/own-css'
import { onOwnCss, ownCssNow } from '@/lib/own-css'
import { hiddenPart } from '@/lib/own-css/check'
import { isSheetAside } from '@/lib/own-css/sheet'
import { commands } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

const DRAWN = 600 // ms after a change: the page is there and has stopped moving
const AGAIN = 5000 // ms
const PAUSE = 2000 // ms without a key or the wheel
const MOST_SKIPPED = 3

export function useOwnCssGuard(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let approved: string | null = null
    const look = (isFresh: boolean) => {
      const stamp = ownCssNow()
      if (stamp === null) return
      // In Settings the page is without it; it is looked at after that.
      const hidden = isSheetAside() ? null : hiddenPart(isFresh)
      if (hidden) return void commands.ownCssFails(stamp, hidden)
      if (approved === stamp) return
      approved = stamp
      void commands.ownCssWorks(stamp)
    }
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(() => look(true), DRAWN)
    }
    soon()
    // A look takes 50 ms in a note of 20,000 words. Who types or scrolls sees
    // the page and must not feel it; but it is not put off for ever.
    let usedAt = 0
    let skipped = 0
    const onUse = () => {
      usedAt = performance.now()
    }
    const regularly = setInterval(() => {
      if (document.hidden) return
      const isInUse = performance.now() - usedAt < PAUSE
      if (isInUse && skipped < MOST_SKIPPED) return void skipped++
      skipped = 0
      look(false)
    }, AGAIN)
    window.addEventListener('keydown', onUse, true)
    window.addEventListener('wheel', onUse, { capture: true, passive: true })
    const stops = [
      onOwnCss(soon),
      useUIStore.subscribe((now, before) => {
        if (
          now.page !== before.page ||
          now.notePath !== before.notePath ||
          now.preferencesOpen !== before.preferencesOpen
        )
          soon()
      }),
    ]
    window.addEventListener('resize', soon) // also shown again after the tray
    return () => {
      clearTimeout(timer)
      clearInterval(regularly)
      stops.forEach(stop => stop())
      window.removeEventListener('resize', soon)
      window.removeEventListener('keydown', onUse, true)
      window.removeEventListener('wheel', onUse, true)
    }
  }, [])

  const { t } = useTranslation()
  const trouble = useOwnCss()?.trouble
  const isWanted = trouble && trouble.key !== 'look.css.without'
  const why = isWanted ? saidText(trouble) : null
  useEffect(() => {
    const { preferencesOpen, preferencesPane } = useUIStore.getState()
    if (why === null || (preferencesOpen && preferencesPane === 'appearance'))
      return
    toast.error(t('look.css.offWhy', { why }))
  }, [why, t])
}
