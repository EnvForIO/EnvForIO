/** The colours of the page as a drawing takes them, and when they change. */
import { LOOK_ATTRIBUTES } from '@/lib/palette'
import type { DiagramTheme } from './drawing'

const DATA = [
  'blue',
  'terracotta',
  'jade',
  'sand',
  'violet',
  'leaf',
  'orchid',
  'slate',
]

let pen: CanvasRenderingContext2D | null | undefined

/** Always as #rrggbb: the build writes #fff, and red for #f00. */
function inFull(color: string): string {
  if (color === '' || /^#[\da-f]{6}$/i.test(color)) return color
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return color
  pen.fillStyle = '#000000'
  pen.fillStyle = color
  return pen.fillStyle
}

export function themeNow(): DiagramTheme {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const color = (name: string) => inFull(style.getPropertyValue(name).trim())
  return {
    isDark: root.classList.contains('dark'),
    font: getComputedStyle(document.body).fontFamily || 'sans-serif',
    background: color('--background'),
    text: color('--foreground'),
    line: color('--muted-foreground'),
    box: color('--selected'),
    boxText: color('--selected-text'),
    group: color('--muted'),
    border: color('--border-strong'),
    late: color('--destructive'),
    data: DATA.map(name => color(`--data-${name}`)),
  }
}

export const themeKey = (theme: DiagramTheme) => Object.values(theme).join(';')

const listeners = new Set<() => void>()
let watch: (() => void) | null = null

function start(): () => void {
  let last = themeKey(themeNow())
  const look = () => {
    const now = themeKey(themeNow())
    if (now === last) return
    last = now
    for (const listener of listeners) listener()
  }
  const changed = new MutationObserver(look)
  changed.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [...LOOK_ATTRIBUTES, 'lang'],
  })
  const contrast = window.matchMedia('(prefers-contrast: more)')
  contrast.addEventListener('change', look)
  return () => {
    changed.disconnect()
    contrast.removeEventListener('change', look)
  }
}

/** Another palette, light, dark or more contrast. Returns how to stop. */
export function onTheme(listener: () => void): () => void {
  listeners.add(listener)
  watch ??= start()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    watch?.()
    watch = null
  }
}
