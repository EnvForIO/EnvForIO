/**
 * After the words of headings were changed: says how many links led to them
 * by the old ones, and updates them when asked to. A note has one message at
 * a time: what is changed while that waits for an answer comes to it, and
 * what is taken back goes from it.
 */
import { toast } from 'sonner'
import {
  hasOtherWords,
  together,
} from '@/components/note-editor/headings/pairs'
import { noteName } from '@/lib/note-path'
import { countHeadingLinks, updateHeadingLinks } from '@/api/note-links'
import { errorText } from '@/api/papers'
import i18n from '@/i18n/config'
import { inRow } from '@/i18n/words'
import type { HeadingChange } from '@/lib/tauri-bindings'

const SHOWN_FOR = 12_000 // ms; it comes while one goes on writing

interface Offer {
  change: HeadingChange
  /** Of the message that is there now, if one is. */
  id: string | null
  isCounting: boolean
}

const offers = new Map<string, Offer>() // by path
let last = 0

function end(path: string, { id }: Offer): void {
  offers.delete(path)
  if (id !== null) toast.dismiss(id)
}

/** The user closed it, or it went by itself. */
function gone(path: string, id: string): void {
  const offer = offers.get(path)
  if (offer?.id !== id) return
  // sonner shows no new message under the name of one that has gone.
  offer.id = null
  if (!offer.isCounting) offers.delete(path)
}

export async function headingChanged(
  path: string,
  change: HeadingChange
): Promise<void> {
  const open = offers.get(path)
  const offer: Offer = {
    change: open ? together(open.change, change) : change,
    id: open?.id ?? null,
    isCounting: true,
  }
  if (!hasOtherWords(offer.change)) return open && end(path, open)
  offers.set(path, offer)
  // Nobody asked for this: when it fails, the links just stay.
  const { links, headings } = await countHeadingLinks(path, offer.change).catch(
    () => ({ links: 0, headings: 0 })
  )
  if (offers.get(path) !== offer) return // a later one says it, or it is done
  offer.isCounting = false
  if (links === 0) return end(path, offer)
  const id = (offer.id ??= `heading-${++last}`)
  const text =
    headings === 1
      ? i18n.t('links.leadToHeading', { count: links })
      : i18n.t('links.leadToHeadings', { count: links, headings })
  toast(text, {
    id,
    duration: SHOWN_FOR,
    onDismiss: () => gone(path, id),
    onAutoClose: () => gone(path, id),
    action: {
      label: i18n.t('links.updateThem', { count: links }),
      onClick: () => {
        const asked = offers.get(path)
        if (asked?.id !== id) return
        offers.delete(path)
        void update(path, asked.change)
      },
    },
  })
}

async function update(path: string, change: HeadingChange): Promise<void> {
  try {
    const { links, notRelinked } = await updateHeadingLinks(path, change)
    if (links > 0) toast(i18n.t('links.updated', { count: links }))
    if (notRelinked.length > 0)
      toast.warning(
        i18n.t('notes.notRelinked', {
          notes: inRow(...notRelinked.map(noteName)),
        })
      )
  } catch (error) {
    toast.error(errorText(error))
  }
}
