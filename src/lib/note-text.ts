/**
 * The look of the text of notes: font, size, line height and line width, as
 * chosen in Preferences or in a note's menu. It becomes a few tokens on the
 * root, `--note-*`, which note-editor.css and pages.css use. Sizes are in rem,
 * so they follow the app's text size too, and in whole px in Default.
 *
 * A copy in localStorage is there before the first paint, and tells the other
 * windows of a change, as in lib/text-size.ts.
 */
import type { NoteLine, NoteText, NoteWidth } from './tauri-bindings'

const KEY = 'note-text'

export const NORMAL: NoteText = {
  font: null,
  size: 17,
  line: 'normal',
  width: 'normal',
}
export const SIZES = { least: 14, most: 22 } // px

const LINES: Record<NoteLine, number> = {
  close: 1.5,
  normal: 29 / 17,
  open: 1.9,
}
/** Characters in a line; null: as wide as the page. */
export const CHARACTERS: Record<NoteWidth, number | null> = {
  narrow: 58,
  normal: 72,
  wide: 90,
  full: null,
}
const WIDEST = 999 // rem
const CHARACTER = 560 / 72 / 17 // of the size, on average in Segoe UI

// ---------------------------------------------------------------------------
// Fonts

interface Font {
  name: string
  /** What stands behind it, for the signs it lacks. */
  behind: string
  /** How wide its text is against Segoe UI's, so a line has as many signs. */
  wide: number
}

const SERIF = 'var(--han-reading), serif'
const SANS = 'var(--han), sans-serif'
const MONO = 'Consolas, var(--han), monospace'

/** Those of Windows, then of macOS and Linux; only the ones that are there
 *  are offered. Text faces that have a real italic. */
const FONTS: Font[] = [
  { name: 'Sitka Text', behind: SERIF, wide: 1.06 },
  { name: 'Georgia', behind: SERIF, wide: 0.99 },
  { name: 'Cambria', behind: SERIF, wide: 0.95 },
  { name: 'Calibri', behind: SANS, wide: 0.92 },
  { name: 'Cascadia Code', behind: MONO, wide: 1.32 },
  { name: 'Charter', behind: SERIF, wide: 0.98 },
  { name: 'Avenir Next', behind: SANS, wide: 1.02 },
  { name: 'Menlo', behind: MONO, wide: 1.35 },
  { name: 'Noto Serif', behind: SERIF, wide: 1.07 },
  { name: 'Noto Sans', behind: SANS, wide: 1.04 },
  { name: 'DejaVu Sans Mono', behind: MONO, wide: 1.35 },
]

const APP = 'var(--note-sans)'

export function familyOf(name: string | null): string {
  const font = FONTS.find(one => one.name === name)
  return font ? `'${font.name}', ${font.behind}` : APP
}

let there: string[] | undefined

/** The fonts of this computer. A font that is not there leaves the width of a
 *  text to the one behind it. */
export function fontsHere(): string[] {
  if (there) return there
  const pen = document.createElement('canvas').getContext('2d')
  if (!pen) return (there = [])
  const width = (family: string) => {
    pen.font = `72px ${family}`
    return pen.measureText('mmmmmlliWQ@&gf0').width
  }
  const bare = ['monospace', 'serif'].map(kind => [kind, width(kind)] as const)
  there = FONTS.map(font => font.name).filter(name =>
    bare.some(([kind, plain]) => width(`'${name}', ${kind}`) !== plain)
  )
  return there
}

// ---------------------------------------------------------------------------
// On the page

const rem = (px: number) => `${Math.round(px) / 16}rem`

/** The tokens of a look. */
export function tokensOf({ font, size, line, width }: NoteText) {
  const known = FONTS.find(one => one.name === font)
  const px = Math.min(SIZES.most, Math.max(SIZES.least, size))
  // One from a newer EnvForIO may not be known here.
  const characters = width in CHARACTERS ? CHARACTERS[width] : 72
  const heading = (share: number) => Math.round(px * share)
  return {
    '--note-font': familyOf(font),
    // Segoe UI Variable has no italic, and none is made up (App.css).
    '--note-italic': known ? familyOf(font) : `'Segoe UI', ${APP}`,
    '--note-title': known ? familyOf(font) : 'var(--note-display)',
    '--note-size': rem(px),
    '--note-line-height': rem(px * (LINES[line] ?? 29 / 17)),
    '--note-h1': rem(heading(24 / 17)),
    '--note-h1-line': rem(heading(24 / 17) * 1.5),
    '--note-h2': rem(heading(20 / 17)),
    '--note-h2-line': rem(heading(20 / 17) * 1.5),
    '--note-measure':
      characters === null
        ? `${WIDEST}rem`
        : rem(characters * CHARACTER * px * (known?.wide ?? 1)),
  }
}

type Change = () => void
type Around = (change: Change) => void

const keepers = new Set<Around>()

/** An editor keeps its place in the text while the look changes: `around` is
 *  given the change to run. Returns how to stop. */
export function aroundNoteText(around: Around): () => void {
  keepers.add(around)
  return () => keepers.delete(around)
}

let shown = ''

function show(look: NoteText): void {
  const tokens = Object.entries(tokensOf({ ...NORMAL, ...look }))
  const css = `:root{${tokens.map(([name, value]) => `${name}:${value}`).join(';')}}`
  if (css === shown) return
  shown = css
  // Not on the element itself: the user's own CSS could not change it then.
  let sheet = document.querySelector('style[data-note-text]')
  if (!sheet) {
    sheet = document.createElement('style')
    sheet.setAttribute('data-note-text', '')
    document.head.append(sheet)
  }
  const put = sheet
  const change: Change = () => {
    put.textContent = css
  }
  // All of them look where they are before the one change, and after it.
  ;[...keepers].reduce<Change>((inner, around) => () => around(inner), change)()
}

/** Shows the look of last time, and follows the other windows from then on. */
export function startNoteText(): void {
  const showSaved = () => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      show((saved ?? NORMAL) as NoteText)
    } catch {
      show(NORMAL)
    }
  }
  showSaved()
  window.addEventListener('storage', event => {
    if (event.key === KEY) showSaved()
  })
}

/** Called with the preferences whenever they are read or saved. */
export function rememberNoteText(look: NoteText): void {
  show(look)
  try {
    localStorage.setItem(KEY, JSON.stringify(look))
  } catch {
    // It comes with the preferences, a moment later.
  }
}
