/**
 * The formula as it looks right now, shown while its source is edited: under
 * the line for $...$ (`tooltip.ts`), below the source for one on lines of its
 * own (`preview/math-widget.ts`). A formula is broken half of the time while
 * it is typed, so the last good picture stays, paler, with a short reason.
 */
import i18n from '@/i18n/config'
import { drawnOf, isBlankScan, type Drawn } from './drawable'
import type { Macros } from './macros'
import { renderDrawn, renderMath, type Rendered } from './render'
import { scanOf } from './scan'

/** The moment between "_" and what comes after it is no mistake. */
const whole = (tex: string) =>
  tex.replace(/(?<!\\)([_^])(?=\s*(?:$|[}&]|\\\\|\\end))/g, '$1{}')

export function showLive(
  box: HTMLElement,
  tex: string,
  display: boolean,
  macros: Macros
): void {
  show(box, renderMath(whole(tex), display, macros), tex === '')
}

/** One on lines of its own, with its numbers. */
export function showLiveBlock(box: HTMLElement, drawn: Drawn): void {
  const { scan, macros, numbers, references } = drawn
  const source = whole(scan.source)
  const now =
    source === scan.source
      ? drawn
      : drawnOf(scanOf(source, scan.isOwn), macros, numbers, references)
  show(box, renderDrawn(now), isBlankScan(scan))
}

function show(box: HTMLElement, rendered: Rendered, isEmpty: boolean): void {
  if (box.childElementCount === 0) {
    box.setAttribute('aria-hidden', 'true') // the source is read instead
    box.append(document.createElement('div'), document.createElement('div'))
  }
  const [picture, note] = box.children
  if (!picture || !note) return
  picture.className = 'note-live-picture'
  note.className = 'note-live-note'

  const { html, error } = rendered
  box.classList.toggle('note-live-broken', error !== null)
  if (error === null) picture.innerHTML = html // KaTeX's own output
  note.textContent = isEmpty ? i18n.t('noteEditor.formulaHint') : error
}
