/**
 * After something is deleted: says so, with an Undo button that brings back
 * that very thing, whatever was changed or deleted after it. Ctrl+Z undoes
 * the last change and says which one, with a Redo button.
 */
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { toast } from 'sonner'
import { useUndo } from '@/api/tasks'
import { errorText, saidText } from '@/api/error-text'
import { names } from '@/lib/names'
import { notice } from '@/lib/notice'
import type { Undone } from '@/lib/tauri-bindings'

let shown: string | null = null // the id of the last such message

/** One message, about the last. Not the same id for all: sonner would take the
 * new one away with the one whose button was clicked. */
function inPlaceOfLast(change: number): string {
  if (shown !== null) toast.dismiss(shown)
  shown = `undone ${change}`
  return shown
}

/** The id of the message that offers to undo this change. Not one id for all:
 *  sonner drops a new message with the id of one that is just going. */
export const offerOf = (change: number) => `offer ${change}`

/** What happened, by name: it may be on another page, or long ago. */
function told(undone: Undone, t: TFunction): string {
  const { outcome, isRedo } = undone
  // Rust names the change in English: "Delete task".
  const what = t(`undo.what.${undone.what}`, { defaultValue: undone.what })
  const title = names(undone.titles, t)
  if (title === '') return t(isRedo ? 'undo.redone' : 'undo.done', { what })
  switch (outcome) {
    case 'Gone':
      return t(isRedo ? 'undo.deletedAgain' : 'undo.removedAgain', { title })
    case 'Back':
      return t(isRedo ? 'undo.addedAgain' : 'undo.broughtBack', { title })
    case 'Changed':
      return t(isRedo ? 'undo.redoneTo' : 'undo.doneTo', { what, title })
  }
}

/**
 * Undoes a change (default: the last one) and says what that was, with a
 * button for the opposite.
 */
export function useUndoAndTell() {
  const { t } = useTranslation()
  const undo = useUndo()
  // Promises, not mutate's callbacks: those are dropped when the component
  // is gone by then, as the deleted thing's own page usually is.
  const run = (change: number | null = null): void =>
    void undo.mutateAsync(change).then(
      undone => {
        if (undone === null) return void toast(t('undo.nothing'))
        toast.dismiss(offerOf(undone.undid)) // it says that it happened
        notice(told(undone, t), {
          id: inPlaceOfLast(undone.back),
          description: undone.note ? saidText(undone.note) : undefined,
          action: {
            label: t(undone.isRedo ? 'undo.undo' : 'undo.redo'),
            onClick: () => run(undone.back),
          },
        })
      },
      error =>
        toast.error(t('undo.failed', { why: errorText(error) }), {
          description: change === null ? t('undo.skipped') : undefined,
        })
    )
  return run
}

/** Says `text`, with a button that undoes that change. */
export function useOfferUndo() {
  const { t } = useTranslation()
  const undo = useUndoAndTell()
  return (text: string, change: number | null) =>
    change !== null &&
    notice(text, {
      id: offerOf(change),
      action: { label: t('undo.undo'), onClick: () => undo(change) },
    })
}

/** Runs `remove`, which resolves to the change's id, then offers to undo it.
 * No id: there was nothing to remove. */
export function useDeleteAndOfferUndo() {
  const { t } = useTranslation()
  const offer = useOfferUndo()
  return (title: string, remove: Promise<number | null>) =>
    void remove.then(
      change => offer(t('undo.deleted', { title }), change),
      error => toast.error(errorText(error))
    )
}
