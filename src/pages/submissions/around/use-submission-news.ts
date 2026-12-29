/**
 * For the whole main window, once: a click on a notification opens its paper,
 * and right after a paper was added or decided the status the idea could have
 * next is offered (`offerFor`; the idea's page keeps the offer). Messages that
 * are no longer true go (`told.ts`).
 */
import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { saveIdea } from '@/api/ideas'
import { useSubmissions } from '@/api/submissions'
import i18n from '@/i18n/config'
import { commands, type Submission } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { openDates } from '../dates'
import { offerFor } from './idea'
import { dropUntrue, noticeWhile } from './told'
import { currentOf } from './turn'

/** Emitted by `desktop::notices` in Rust. */
const OPEN_SUBMISSION = 'open-submission'

export function useSubmissionNotices(): void {
  useEffect(() => {
    const stop = listen<number | null>(OPEN_SUBMISSION, ({ payload }) =>
      useUIStore.getState().openSubmission(payload)
    )
    return () => void stop.then(unlisten => unlisten())
  }, [])

  const client = useQueryClient()
  const { data: all } = useSubmissions()
  const before = useRef<Submission[] | undefined>(undefined)
  useEffect(() => {
    const last = before.current
    before.current = all
    if (all) dropUntrue(all)
    if (!all || !last) return
    for (const s of all) {
      const old = last.find(one => one.id === s.id)
      if (!s.idea) continue
      // One added with its outcome is no news.
      const isNew = s.idea.id !== old?.idea?.id && s.outcome === null
      const isDecided =
        old !== undefined &&
        (s.outcome !== old.outcome ||
          (s.outcome === 'Accepted' &&
            (s.needs !== old.needs ||
              openDates(s).length < openDates(old).length)))
      if (!isNew && !isDecided) continue
      void offer(s.idea.id, all)
    }

    async function offer(ideaId: number, all: Submission[]) {
      const idea = await commands.getIdea(ideaId)
      if (idea.status !== 'ok') return
      const { status } = idea.data
      const offerIn = (all: Submission[]) =>
        offerFor(
          status,
          currentOf(all, s => s.idea?.id === ideaId)
        )
      const next = offerIn(all)
      if (!next) return
      const t = i18n.t.bind(i18n)
      noticeWhile(
        all => offerIn(all)?.key === next.key,
        t(`submissions.around.offer.${next.status}`, {
          venue: next.submission.venue,
        }),
        {
          id: `idea-next-${ideaId}`,
          description: idea.data.title,
          action: {
            label: t(`submissions.around.set.${next.status}`),
            onClick: () =>
              void saveIdea(client, ideaId, { status: next.status }),
          },
        }
      )
    }
  }, [all, client])
}
