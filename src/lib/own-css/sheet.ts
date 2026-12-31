/**
 * The user's own CSS on the page: a constructed sheet, which comes after all
 * others. Rust has looked it through (`service/style`): it is whole, and
 * loads nothing.
 *
 * While Settings is open the sheet is aside, as a whole. So nothing in it, no
 * filter on the page, cover or animation, can reach the switch that turns it
 * off, and no list of dangerous rules has to be complete for that.
 */
let sheet: CSSStyleSheet | null = null
let stamped = ''
let isAside = false

function show(): void {
  if (sheet) sheet.disabled = isAside
  // What draws with colours it has read looks at this (lib/palette.ts).
  const { dataset } = document.documentElement
  if (sheet && !isAside) dataset.ownCss = stamped
  else delete dataset.ownCss
}

export function putOnSheet(css: string, stamp: string): void {
  const next = new CSSStyleSheet()
  next.replaceSync(css)
  takeOffSheet()
  sheet = next
  stamped = stamp
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, next]
  show()
}

/** Also for a page that has crashed: its message must be seen. */
export function takeOffSheet(): void {
  if (!sheet) return
  const old = sheet
  sheet = null
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
    one => one !== old
  )
  show()
}

/** While Settings is open; also for a sheet that comes in the meantime. */
export function putSheetAside(aside: boolean): void {
  isAside = aside
  show()
}

export const isSheetAside = (): boolean => isAside

/** What `look` finds without the sheet. Nothing is painted in between, and
 *  nothing begins to fade. */
export function withoutSheet<T>(look: () => T): T {
  if (!sheet || isAside) return look()
  const root = document.documentElement
  root.setAttribute('data-new-theme', '') // no transitions (theme-variables.css)
  sheet.disabled = true
  try {
    return look()
  } finally {
    sheet.disabled = false
    void getComputedStyle(document.body).color
    root.removeAttribute('data-new-theme')
  }
}
