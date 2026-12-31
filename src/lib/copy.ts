/**
 * Puts a text on the clipboard, exactly as given. Whoever calls it shows that
 * it worked, where the user clicked; that it failed is said here.
 */
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import i18n from '@/i18n/config'

/** How long "Copied" shows, ms. */
export const COPIED_FOR = 2000

/** A picture, which may still be in the making. Throws when it fails. */
export const putPicture = (png: Promise<Blob>): Promise<void> =>
  navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])

/** The same as `copyText`, for a picture. */
export async function copyPicture(png: Promise<Blob>): Promise<boolean> {
  try {
    await putPicture(png)
    return true
  } catch (error) {
    toast.error(i18n.t('copy.failed', { why: errorText(error) }))
    return false
  }
}

/** Resolves to whether it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await writeText(text)
    return true
  } catch (error) {
    toast.error(i18n.t('copy.failed', { why: errorText(error) }))
    return false
  }
}
