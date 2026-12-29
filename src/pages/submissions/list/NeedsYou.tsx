/** What waits for the user, by date: a reply, a revision, a final version,
 *  or where to send a paper next. */
import { useTranslation } from 'react-i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { allText, nextText, URGENCY_TEXT } from '../words'
import { focusFirstRow } from './list-keys'
import { useSubmissionList } from './list-store'
import { PaperLine } from './PaperLine'
import { firstNeeds } from './tally'

export function NeedsYou({
  papers,
  today,
  tabStop,
}: {
  papers: Submission[]
  today: string
  tabStop: string | undefined
}) {
  const { t } = useTranslation()
  const setFigure = useSubmissionList(state => state.setFigure)
  const more = papers.length - firstNeeds(papers).length
  const showAll = () => {
    setFigure('needYou')
    // The button is gone with the block.
    requestAnimationFrame(focusFirstRow)
  }
  return (
    <section>
      <h3 className="type-section mb-1">{t('submissions.list.needsYou')}</h3>
      {firstNeeds(papers).map(s => {
        const next = nextText(s, today, t)
        return (
          <PaperLine
            key={s.id}
            submission={s}
            place="needs"
            tabStop={tabStop}
            className="flex h-8 min-h-8! items-baseline gap-3 py-1.5!"
          >
            <span
              data-tip-on-focus
              className="relative min-w-0 truncate text-ui"
            >
              {s.title}
            </span>
            <span className="relative min-w-32 shrink-[20] truncate text-xs text-muted-foreground">
              {where(s)}
            </span>
            <span
              {...tip(allText(s, today, t))}
              className={cn(
                'relative ms-auto shrink-0 text-ui whitespace-nowrap',
                next?.urgency && ['font-medium', URGENCY_TEXT[next.urgency]]
              )}
            >
              {next?.text}
            </span>
          </PaperLine>
        )
      })}
      {more > 0 && (
        <button
          type="button"
          onClick={showAll}
          className="mt-1 rounded-sm text-ui text-primary hover:underline"
        >
          {t('submissions.list.moreNeeds', { n: more })}
        </button>
      )}
    </section>
  )

  function where(s: Submission): string {
    if (s.outcome === 'Rejected')
      return t('submissions.list.rejectedBy', { venue: s.venue })
    if (s.points === 0 || s.outcome !== null) return s.venue
    return t('submissions.list.pointsDone', {
      venue: s.venue,
      done: s.pointsDone,
      count: s.points,
    })
  }
}
