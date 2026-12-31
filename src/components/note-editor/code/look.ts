/**
 * The colours and fonts of the page for a picture of code, light or dark
 * whichever the app is in. All come from the page's own styles, so another
 * palette, the user's own CSS and another code font are in the picture too.
 */
import { paletteFor } from '@/lib/theme-class'
import { noteHighlight } from '../markdown/highlight'

export interface Look {
  frame: string // the ground around the blocks
  paper: string
  ink: string
  faint: string
  /** What a colour of the styles is, by how it is written there. */
  colors: Map<string, string>
  mono: string
  sans: string
}

function read(): Look {
  const probe = document.createElement('span')
  document.body.append(probe)
  const style = getComputedStyle(probe)
  const color = (written: string) => {
    probe.style.color = written
    return style.color
  }
  const font = (written: string) => {
    probe.style.fontFamily = written
    return style.fontFamily
  }
  const colors = new Map<string, string>()
  for (const { color: written } of noteHighlight.specs)
    if (typeof written === 'string') colors.set(written, color(written))
  const look = {
    frame: color('var(--frame)'),
    paper: color('var(--background)'),
    ink: color('var(--note-ink)'),
    faint: color('var(--muted-foreground)'),
    colors,
    mono: font('var(--font-mono)'),
    sans: font('var(--font-sans)'),
  }
  probe.remove()
  return look
}

/** The other one of light and dark, with its palette, is put on the page, read and taken off
 *  again before anything is drawn: no other way gives all that a palette and
 *  the user's own CSS say. `data-new-theme` is as in lib/theme-class.ts. */
export function readLook(isDark: boolean): Look {
  const root = document.documentElement
  if (root.classList.contains('dark') === isDark) return read()
  const was = root.className
  const palette = root.dataset.palette
  const side = isDark ? 'dark' : 'light'
  root.setAttribute('data-new-theme', '')
  root.classList.remove('light', 'dark')
  root.classList.add(side)
  root.dataset.palette = paletteFor(side)
  try {
    return read()
  } finally {
    root.className = was
    if (palette === undefined) delete root.dataset.palette
    else root.dataset.palette = palette
    void getComputedStyle(document.body).color
    root.removeAttribute('data-new-theme')
  }
}
