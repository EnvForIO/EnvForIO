/**
 * Messages about a paper that go once what they say is no longer so: an
 * acceptance stays on the screen for a minute, and must not outlive the step
 * that was deleted, here or in another window. Whoever shows one says how to
 * tell from the list; `useSubmissionNotices` asks whenever that is read anew.
 */
import { toast } from 'sonner'
import { notice } from '@/lib/notice'
import type { Submission } from '@/lib/tauri-bindings'

type IsStill = (all: Submission[]) => boolean

const told = new Map<string, IsStill>() // by the message's id

/** `notice`, for as long as `isStill`. */
export function noticeWhile(
  isStill: IsStill,
  text: string,
  options: NonNullable<Parameters<typeof notice>[1]> & { id: string }
): void {
  told.set(options.id, isStill)
  notice(text, options)
}

export function dropUntrue(all: Submission[]): void {
  const shown = toast.getToasts().map(({ id }) => id)
  for (const [id, isStill] of told) {
    if (shown.includes(id) && isStill(all)) continue
    told.delete(id)
    toast.dismiss(id)
  }
}
