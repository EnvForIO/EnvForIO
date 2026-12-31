/** A drawing on the clipboard: as SVG text, or as a picture for Word, slides
 *  and chats. */
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import i18n from '@/i18n/config'
import { copyText } from '@/lib/copy'
import type { Picture } from './safe-svg'
import { addressOf } from './show'
import { themeNow } from './theme'

const SHARP = 2 // dots per px
const MOST_DOTS = 32_000_000 // more, and it is copied less sharp

export const copySvg = ({ svg }: Picture) => copyText(svg)

async function png(picture: Picture): Promise<Blob> {
  const { width, height } = picture
  const image = new Image(width, height)
  image.src = addressOf(picture)
  await image.decode()
  const scale = Math.min(SHARP, Math.sqrt(MOST_DOTS / (width * height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('No canvas')
  // Not see-through: light letters would be lost on a white page.
  pen.fillStyle = themeNow().background
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('No picture'))),
      'image/png'
    )
  )
}

/** Resolves to whether it worked; the user is told if not. */
export async function copyPng(picture: Picture): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': png(picture) }),
    ])
    return true
  } catch (error) {
    toast.error(i18n.t('copy.failed', { why: errorText(error) }))
    return false
  }
}
