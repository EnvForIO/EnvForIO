/** Notes that what a venue asks for was sent, also on a day that has been and
 *  where only the user's own date says so. */
import { useToday } from '@/api/tasks'
import { useTranslation } from 'react-i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { deedText, lookOn, usualLook } from '../list/steps'
import { useNote, type WithDate } from '../list/use-note'
import { SENT_BY, type Asked } from './timeline'

export function useSent(s: Submission) {
  const { t } = useTranslation()
  const today = useToday()
  const note = useNote(s)
  return {
    isPending: note.isPending,
    /** Today, from the bar or a ring. */
    now: (what: Asked) => note.did(SENT_BY[what]),
    /** Resolves to null once it is kept, else to why not. */
    on: (
      what: Asked,
      day: string,
      withDate?: WithDate
    ): Promise<string | null> =>
      today
        ? note.send(
            { type: SENT_BY[what] },
            deedText('told', SENT_BY[what], s, t),
            {
              since: day,
              lookOn:
                what === 'SendFinal'
                  ? null
                  : lookOn(usualLook(s, today), today),
            },
            withDate
          )
        : Promise.resolve(null),
  }
}
