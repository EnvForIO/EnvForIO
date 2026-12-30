/**
 * Reading key presses in text inputs.
 *
 * While an input method (Chinese, Japanese, Korean) composes a word, Enter
 * picks a candidate, Escape drops them and the arrows go through them. None
 * of these is for the app. `quietWhileComposing` keeps them from every
 * handler, ours and those of libraries, in one place.
 */
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

/**
 * NOTE: `isComposing` alone is not enough. WebKit (the webview on macOS and
 * Linux) ends the composition before it delivers this keydown, so the flag is
 * already false; the key code is still 229 there (WebKit bug 165004).
 */
const isComposing = (e: KeyboardEvent): boolean =>
  e.isComposing || e.keyCode === 229

const stop = (e: Event): void => {
  if (isComposing(e as KeyboardEvent)) e.stopPropagation()
}

/** Call once per window, before anything else listens for keys. */
export function quietWhileComposing(): void {
  window.addEventListener(
    'keydown',
    e => {
      if (!isComposing(e)) return
      const editor =
        e.target instanceof Element ? e.target.closest('.cm-editor') : null
      // CodeMirror has to see them, it follows the composition itself; what
      // is around it does not. The same listener is only added once.
      if (editor) editor.addEventListener('keydown', stop)
      else e.stopImmediatePropagation()
    },
    true
  )
}

/** An Enter that means "submit". */
export const isEnter = (e: ReactKeyboardEvent): boolean =>
  e.key === 'Enter' && !isComposing(e.nativeEvent)
