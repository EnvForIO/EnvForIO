/** The buttons on a drawing: larger, and copying it. */
import i18n from '@/i18n/config'
import { COPIED_FOR } from '@/lib/copy'
import { copyPng, copySvg } from './copy'
import { openLarge } from './large'
import type { Picture } from './safe-svg'

export function button(text: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = text
  // The cursor stays where it is.
  element.addEventListener('mousedown', event => event.preventDefault())
  element.addEventListener('click', onClick)
  return element
}

/** Answers in its place, as "Copy" at a code block does. */
export function copyButton(
  text: string,
  copy: () => Promise<boolean>
): HTMLButtonElement {
  let timer: ReturnType<typeof setTimeout> | undefined
  const element = button(text, () => {
    void copy().then(done => {
      if (!done) return
      clearTimeout(timer)
      element.textContent = i18n.t('copy.done')
      timer = setTimeout(() => (element.textContent = text), COPIED_FOR)
    })
  })
  element.setAttribute('aria-live', 'polite')
  return element
}

export const copyButtons = (picture: Picture) => [
  copyButton(i18n.t('diagram.copyPicture'), () => copyPng(picture)),
  copyButton(i18n.t('diagram.copySvg'), () => copySvg(picture)),
]

export function toolsOf(picture: Picture, source: string): HTMLElement {
  const tools = document.createElement('div')
  tools.className = 'note-diagram-tools'
  tools.append(
    button(i18n.t('diagram.larger'), () => openLarge(picture, source)),
    ...copyButtons(picture)
  )
  return tools
}
