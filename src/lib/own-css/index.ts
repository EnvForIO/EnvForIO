/**
 * The user's own CSS (`style.css`, Settings, Appearance) in this window: there
 * before the first paint, and again whenever Rust says that it changed. The
 * main window also looks whether its page can still be used (`check.ts`).
 */
import { listen } from '@tauri-apps/api/event'
import { logger } from '@/lib/logger'
import { commands } from '@/lib/tauri-bindings'
import { putOnSheet, takeOffSheet } from './sheet'

export const OWN_CSS_CHANGED = 'own-css-changed' // desktop/style.rs

let shown: string | null = null

/** The stamp of the sheet on the page. */
export const ownCssNow = (): string | null => shown

const listeners = new Set<() => void>()

/** Calls `listener` when another sheet is on the page; returns how to stop. */
export function onOwnCss(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function show(): Promise<void> {
  try {
    const { css, stamp } = await commands.getOwnCss()
    if (stamp === shown) return
    shown = null
    if (css === null || stamp === null) return takeOffSheet()
    putOnSheet(css, stamp)
    shown = stamp
    listeners.forEach(listener => listener())
  } catch (error) {
    // The app's own look is there.
    logger.error('The own CSS could not be shown', { error })
  }
}

export async function startOwnCss(): Promise<void> {
  void listen(OWN_CSS_CHANGED, () => void show())
  await show()
}
