/**
 * The formula as it looks right now, shown while its source is edited: under
 * the line for $...$ (`tooltip.ts`), below the source for $$...$$
 * (`preview/math-widget.ts`). A formula is broken half of the time while it
 * is typed, so the last good picture stays, paler, with a short reason.
 */
import i18n from '@/i18n/config'
import { renderMath } from './render'

export function showLive(
  box: HTMLElement,
  tex: string,
  display: boolean
): void {
  if (box.childElementCount === 0) {
    box.setAttribute('aria-hidden', 'true') // the source is read instead
    box.append(document.createElement('div'), document.createElement('div'))
  }
  const [picture, note] = box.children
  if (!picture || !note) return
  picture.className = 'note-live-picture'
  note.className = 'note-live-note'

  // The moment between "_" and what comes after it is no mistake.
  const whole = tex.replace(/(?<!\\)([_^])(?=\s*(?:$|[}&]))/g, '$1{}')
  const { html, error } = renderMath(whole, display)
  box.classList.toggle('note-live-broken', error !== null)
  if (error === null) picture.innerHTML = html // KaTeX's own output
  note.textContent = tex === '' ? i18n.t('noteEditor.formulaHint') : error
}
