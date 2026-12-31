/**
 * A drawing over the whole window: fitted into it, or in its own size, to be
 * scrolled. A click on it changes between the two. A chart is drawn anew for
 * the room there is.
 */
import i18n from '@/i18n/config'
import { pictureOf } from './pictures'
import type { Picture } from './safe-svg'
import { addressOf, imageOf } from './show'
import { button, copyButtons } from './tools'

const LARGEST = 3 // times its own size, when the window has the room

export function openLarge(small: Picture, source: string): void {
  let picture = small
  const dialog = document.createElement('dialog')
  dialog.className = 'note-diagram-large'
  dialog.setAttribute('aria-label', i18n.t('diagram.name'))

  const room = document.createElement('div')
  room.className = 'note-diagram-room'
  const image = imageOf(picture)
  room.append(image)

  let isFitted = true
  const size = button('', () => change())
  const put = () => {
    const { width, height } = picture
    const { clientWidth, clientHeight } = room
    const fit = Math.min(clientWidth / width, clientHeight / height, LARGEST)
    // One that fits as it is has nothing to change to.
    const scale = isFitted ? fit : Math.max(1, fit)
    image.width = Math.floor(width * scale)
    image.height = Math.floor(height * scale)
    size.hidden = fit >= 1
    room.classList.toggle('can-change', fit < 1)
    size.textContent = isFitted
      ? i18n.t('diagram.ownSize')
      : i18n.t('diagram.fit')
  }
  const change = () => {
    isFitted = !isFitted
    put()
  }
  image.addEventListener('click', () => {
    if (!size.hidden) change()
  })

  const bar = document.createElement('div')
  bar.className = 'note-diagram-bar'
  const close = button(i18n.t('common.close'), () => dialog.close())
  bar.append(size, ...copyButtons(picture), close)
  dialog.append(bar, room)

  dialog.addEventListener('keydown', event => {
    // The notes on the page know Escape as well.
    event.stopPropagation()
    if (event.key !== 'Escape') return
    event.preventDefault()
    dialog.close()
  })
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target === room) dialog.close()
  })
  window.addEventListener('resize', put)
  dialog.addEventListener('close', () => {
    window.removeEventListener('resize', put)
    dialog.remove()
  })
  document.body.append(dialog)
  dialog.showModal()
  close.focus()
  put()
  void pictureOf(source, room.clientWidth).then(result => {
    if (!('picture' in result) || result.picture === small) return
    picture = result.picture
    image.src = addressOf(picture)
    bar.replaceChildren(size, ...copyButtons(picture), close)
    put()
  })
}
